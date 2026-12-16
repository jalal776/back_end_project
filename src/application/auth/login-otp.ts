import { normalizeIranMobile } from "@/domain/phone/normalize-phone";
import { shouldOfferPasswordPrompt } from "@/domain/prompt/prompt-eligibility";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { assertAccountActive, registerOrLoadUser } from "@/application/auth/accounts";
import type { AuthDeps } from "@/application/auth/deps";
import { consumeOtpOrThrow, issueOtp } from "@/application/auth/otp-flow";
import { toPublicUser, type PublicUser } from "@/application/auth/public-user";
import { openSession } from "@/application/auth/sessions";

export type OtpLoginResult = {
  token: string;
  user: PublicUser;
  passwordPrompt: { shouldShow: boolean };
};

// why: login OTP is delivered for every valid number, because a new user is created on verify.
export async function sendLoginOtp(
  deps: AuthDeps,
  input: { phone: string; ip: string; userAgent: string | null; captchaToken?: string | null },
): Promise<{ accepted: true }> {
  const phone = normalizeIranMobile(input.phone);
  await issueOtp(deps, {
    phone,
    purpose: "LOGIN",
    ip: input.ip,
    userAgent: input.userAgent,
    captchaToken: input.captchaToken,
    auditEvent: "LOGIN_OTP_SENT",
    deliver: true,
  });
  return { accepted: true };
}

// why: the prompt flag is written into the new Redis session before the response is built.
export async function verifyLoginOtp(
  deps: AuthDeps,
  input: { phone: string; code: string; ip: string; userAgent: string | null },
): Promise<OtpLoginResult> {
  const phone = normalizeIranMobile(input.phone);
  await consumeOtpOrThrow(deps, { phone, purpose: "LOGIN", code: input.code, failureEvent: "LOGIN_OTP_FAILED" });
  const user = await registerOrLoadUser(deps, phone);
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
  const preference = await deps.prisma.userAuthPreference.findUnique({ where: { userId: user.id } });
  const shouldShow = shouldOfferPasswordPrompt({
    hasPassword: user.passwordHash !== null,
    loginMethod: "otp",
    snoozeUntil: preference?.passwordPromptSnoozeUntil ?? null,
    now: deps.now(),
  });
  const opened = await openSession(deps, {
    userId: user.id,
    ipAddress: input.ip,
    userAgent: input.userAgent,
    passwordPromptShown: shouldShow,
  });
  await writeAudit(deps.prisma, {
    userId: user.id,
    eventType: "LOGIN_OTP_SUCCESS",
    ipAddress: input.ip,
    userAgent: input.userAgent,
    metadata: { phone },
  });
  return {
    token: opened.token,
    user: toPublicUser(user),
    passwordPrompt: { shouldShow },
  };
}
