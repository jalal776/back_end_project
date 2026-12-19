import { AuthError } from "@/domain/errors/auth-error";
import { normalizeIranMobile } from "@/domain/phone/normalize-phone";
import { loadCommonPasswords } from "@/domain/password/common-passwords";
import { assertPasswordAllowed } from "@/domain/password/password-policy";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { hmacSha256Hex } from "@/infrastructure/crypto/hmac";
import { hashPassword, verifyPassword } from "@/infrastructure/crypto/password-hasher";
import { randomToken } from "@/infrastructure/crypto/random";
import { consumeResetToken, saveResetToken } from "@/infrastructure/redis/reset-store";
import { assertPasswordUnlocked, clearPasswordFailures } from "@/infrastructure/redis/rate-limit";
import { assertAccountActive } from "@/application/auth/accounts";
import { argonParams, type AuthDeps } from "@/application/auth/deps";
import { consumeOtpOrThrow, issueOtp } from "@/application/auth/otp-flow";
import { setInitialPassword } from "@/application/auth/login-password";
import { notePasswordFailure } from "@/application/auth/password-failures";
import {
  assertFresh,
  revokeEverySession,
  revokeOtherSessions,
  rotateSessionToken,
  type CurrentSession,
} from "@/application/auth/sessions";

// why: the first password is optional and only allowed while the account still has no hash.
export async function setPassword(
  deps: AuthDeps,
  input: { current: CurrentSession; newPassword: string },
): Promise<void> {
  assertFresh(deps, input.current);
  await setInitialPassword(deps, { userId: input.current.user.id, newPassword: input.newPassword });
}

// why: the current password is the fresh proof for this change, so a second step-up is not required.
export async function changePassword(
  deps: AuthDeps,
  input: { current: CurrentSession; currentPassword: string; newPassword: string; ip: string; userAgent: string | null },
): Promise<{ token: string }> {
  if (!input.current.user.passwordHash) throw new AuthError("PASSWORD_LOGIN_UNAVAILABLE");
  await assertPasswordUnlocked(deps.redis, { phone: input.current.user.phone, ip: input.ip });
  const matches = await verifyPassword(input.current.user.passwordHash, input.currentPassword);
  if (!matches) {
    await notePasswordFailure(deps, {
      phone: input.current.user.phone,
      ip: input.ip,
      userId: input.current.user.id,
      userAgent: input.userAgent,
      eventType: "LOGIN_PASSWORD_FAILED",
    });
    throw new AuthError("CURRENT_PASSWORD_INVALID");
  }
  await clearPasswordFailures(deps.redis, input.current.user.phone);
  assertPasswordAllowed(input.newPassword, loadCommonPasswords());
  const passwordHash = await hashPassword(input.newPassword, argonParams(deps.env));
  await deps.prisma.user.update({ where: { id: input.current.user.id }, data: { passwordHash } });
  await revokeOtherSessions(deps, {
    userId: input.current.user.id,
    keepSessionId: input.current.session.id,
    reason: "PASSWORD_CHANGED",
  });
  const token = await rotateSessionToken(deps, input.current);
  await writeAudit(deps.prisma, {
    userId: input.current.user.id,
    eventType: "PASSWORD_CHANGED",
    ipAddress: input.ip,
    userAgent: input.userAgent,
  });
  return { token };
}

// why: forgot-password stays generic, and a missing account still consumes the same send budget.
export async function requestPasswordReset(
  deps: AuthDeps,
  input: { phone: string; ip: string; userAgent: string | null; captchaToken?: string | null },
): Promise<{ accepted: true }> {
  const phone = normalizeIranMobile(input.phone);
  const user = await deps.prisma.user.findUnique({ where: { phone } });
  try {
    await issueOtp(deps, {
      phone,
      purpose: "PASSWORD_RESET",
      ip: input.ip,
      userAgent: input.userAgent,
      captchaToken: input.captchaToken,
      userId: user?.id ?? null,
      auditEvent: "PASSWORD_RESET_REQUESTED",
      deliver: user !== null,
    });
  } catch (error) {
    if (error instanceof AuthError && (error.code === "SMS_SEND_FAILED" || error.code === "SMS_CAP_EXCEEDED")) {
      return { accepted: true };
    }
    throw error;
  }
  return { accepted: true };
}

export type ResetResult = { resetToken: string } | { reset: true };

// why: the OTP is exchanged for a short-lived single-use token, and reset never opens a session.
export async function resetPassword(
  deps: AuthDeps,
  input:
    | { step: "verify"; phone: string; code: string; ip: string; userAgent: string | null }
    | { step: "confirm"; resetToken: string; newPassword: string; ip: string; userAgent: string | null },
): Promise<ResetResult> {
  if (input.step === "verify") return verifyResetOtp(deps, input);
  return confirmReset(deps, input);
}

// why: proving the reset OTP mints a token instead of logging the browser in.
async function verifyResetOtp(
  deps: AuthDeps,
  input: { phone: string; code: string; ip: string; userAgent: string | null },
): Promise<{ resetToken: string }> {
  const phone = normalizeIranMobile(input.phone);
  const user = await deps.prisma.user.findUnique({ where: { phone } });
  await consumeOtpOrThrow(deps, {
    phone,
    purpose: "PASSWORD_RESET",
    code: input.code,
    userId: user?.id ?? null,
    failureEvent: "LOGIN_OTP_FAILED",
  });
  if (!user) throw new AuthError("RESET_TOKEN_INVALID");
  assertAccountActive(user.status);
  const resetToken = randomToken();
  await saveResetToken(deps.redis, {
    tokenHash: hmacSha256Hex(deps.env.OTP_HMAC_SECRET, `reset|${resetToken}`),
    userId: user.id,
    ttlSeconds: deps.env.RESET_TOKEN_TTL_SECONDS,
  });
  return { resetToken };
}

// why: consuming the reset token and replacing the hash happen before every session is revoked.
async function confirmReset(
  deps: AuthDeps,
  input: { resetToken: string; newPassword: string; ip: string; userAgent: string | null },
): Promise<{ reset: true }> {
  const userId = await consumeResetToken(deps.redis, hmacSha256Hex(deps.env.OTP_HMAC_SECRET, `reset|${input.resetToken}`));
  if (!userId) throw new AuthError("RESET_TOKEN_INVALID");
  const user = await deps.prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AuthError("RESET_TOKEN_INVALID");
  assertAccountActive(user.status);
  assertPasswordAllowed(input.newPassword, loadCommonPasswords());
  const passwordHash = await hashPassword(input.newPassword, argonParams(deps.env));
  await deps.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
  await revokeEverySession(deps, { userId: user.id, reason: "PASSWORD_RESET" });
  await writeAudit(deps.prisma, {
    userId: user.id,
    eventType: "PASSWORD_RESET_COMPLETED",
    ipAddress: input.ip,
    userAgent: input.userAgent,
  });
  return { reset: true };
}
