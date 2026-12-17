import { AuthError } from "@/domain/errors/auth-error";
import { normalizeIranMobile } from "@/domain/phone/normalize-phone";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { hashPassword, verifyDummyPassword, verifyPassword } from "@/infrastructure/crypto/password-hasher";
import { assertPasswordUnlocked, clearPasswordFailures, recordPasswordFailure } from "@/infrastructure/redis/rate-limit";
import { argonParams, type AuthDeps } from "@/application/auth/deps";
import { assertAccountActive } from "@/application/auth/accounts";
import { toPublicUser, type PublicUser } from "@/application/auth/public-user";
import { openSession } from "@/application/auth/sessions";
import { loadCommonPasswords } from "@/domain/password/common-passwords";
import { assertPasswordAllowed } from "@/domain/password/password-policy";

export type PasswordLoginResult = {
  token: string;
  user: PublicUser;
  passwordPrompt: { shouldShow: false };
};

// why: password login must never create an account, including when the hash is still empty.
export async function loginWithPassword(
  deps: AuthDeps,
  input: { phone: string; password: string; ip: string; userAgent: string | null },
): Promise<PasswordLoginResult> {
  const phone = normalizeIranMobile(input.phone);
  await assertPasswordUnlocked(deps.redis, { phone, ip: input.ip });
  const user = await deps.prisma.user.findUnique({ where: { phone } });
  if (!user || !user.passwordHash) {
    await verifyDummyPassword(input.password, argonParams(deps.env));
    await notePasswordFailure(deps, { phone, ip: input.ip, userId: user?.id ?? null, userAgent: input.userAgent });
    throw new AuthError(user && !user.passwordHash ? "PASSWORD_LOGIN_UNAVAILABLE" : "INVALID_CREDENTIALS");
  }
  const matches = await verifyPassword(user.passwordHash, input.password);
  if (!matches) {
    await notePasswordFailure(deps, { phone, ip: input.ip, userId: user.id, userAgent: input.userAgent });
    throw new AuthError("INVALID_CREDENTIALS");
  }
  try {
    assertAccountActive(user.status);
  } catch (error) {
    await writeAudit(deps.prisma, {
      userId: user.id,
      eventType: "LOGIN_BLOCKED_STATUS",
      ipAddress: input.ip,
      userAgent: input.userAgent,
      metadata: { phone, status: user.status },
    });
    throw error;
  }
  await clearPasswordFailures(deps.redis, phone);
  const opened = await openSession(deps, {
    userId: user.id,
    ipAddress: input.ip,
    userAgent: input.userAgent,
    passwordPromptShown: false,
  });
  await writeAudit(deps.prisma, {
    userId: user.id,
    eventType: "LOGIN_PASSWORD_SUCCESS",
    ipAddress: input.ip,
    userAgent: input.userAgent,
    metadata: { phone },
  });
  return {
    token: opened.token,
    user: toPublicUser(user),
    passwordPrompt: { shouldShow: false },
  };
}

// why: the initial password can be stored only while the hash is still null, even if two requests race.
export async function setInitialPassword(
  deps: AuthDeps,
  input: { userId: number; newPassword: string },
): Promise<void> {
  assertPasswordAllowed(input.newPassword, loadCommonPasswords());
  const passwordHash = await hashPassword(input.newPassword, argonParams(deps.env));
  const updated = await deps.prisma.user.updateMany({
    where: { id: input.userId, passwordHash: null },
    data: { passwordHash },
  });
  if (updated.count !== 1) throw new AuthError("PASSWORD_ALREADY_SET");
  await writeAudit(deps.prisma, { userId: input.userId, eventType: "PASSWORD_SET" });
}

// why: failed password attempts share one counter so the lockout cannot be skipped by switching messages.
async function notePasswordFailure(
  deps: AuthDeps,
  input: { phone: string; ip: string; userId: number | null; userAgent: string | null },
): Promise<void> {
  await recordPasswordFailure(deps.redis, {
    phone: input.phone,
    ip: input.ip,
    phoneMax: deps.env.PASSWORD_FAIL_MAX_PER_PHONE,
    ipMax: deps.env.PASSWORD_FAIL_MAX_PER_IP,
    windowSeconds: deps.env.PASSWORD_FAIL_WINDOW_SECONDS,
  });
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: "LOGIN_PASSWORD_FAILED",
    ipAddress: input.ip,
    userAgent: input.userAgent,
    metadata: { phone: input.phone },
  });
}
