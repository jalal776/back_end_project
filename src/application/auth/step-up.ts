import { AuthError } from "@/domain/errors/auth-error";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { verifyPassword } from "@/infrastructure/crypto/password-hasher";
import type { AuthDeps } from "@/application/auth/deps";
import { consumeOtpOrThrow, issueOtp } from "@/application/auth/otp-flow";
import { rotateSessionToken, type CurrentSession } from "@/application/auth/sessions";

// why: step-up always uses the account phone, never a number supplied by the browser.
export async function sendStepUpOtp(
  deps: AuthDeps,
  input: { current: CurrentSession; ip: string; userAgent: string | null; captchaToken?: string | null },
): Promise<{ accepted: true }> {
  await issueOtp(deps, {
    phone: input.current.user.phone,
    purpose: "STEP_UP",
    ip: input.ip,
    userAgent: input.userAgent,
    captchaToken: input.captchaToken,
    userId: input.current.user.id,
    auditEvent: "STEP_UP_OTP_SENT",
    deliver: true,
  });
  return { accepted: true };
}

// why: users without a password can only prove a fresh session with OTP.
export async function verifyStepUp(
  deps: AuthDeps,
  input: {
    current: CurrentSession;
    method: "otp" | "password";
    code?: string;
    password?: string;
    ip: string;
    userAgent: string | null;
  },
): Promise<{ token: string }> {
  if (input.method === "password") {
    if (!input.current.user.passwordHash || !input.password) throw new AuthError("PASSWORD_LOGIN_UNAVAILABLE");
    const matches = await verifyPassword(input.current.user.passwordHash, input.password);
    if (!matches) {
      await writeAudit(deps.prisma, {
        userId: input.current.user.id,
        eventType: "STEP_UP_FAILED",
        ipAddress: input.ip,
        userAgent: input.userAgent,
      });
      throw new AuthError("CURRENT_PASSWORD_INVALID");
    }
  } else {
    if (!input.code) throw new AuthError("OTP_INVALID");
    await consumeOtpOrThrow(deps, {
      phone: input.current.user.phone,
      purpose: "STEP_UP",
      code: input.code,
      userId: input.current.user.id,
      failureEvent: "STEP_UP_FAILED",
    });
  }
  const token = await rotateSessionToken(deps, input.current);
  await writeAudit(deps.prisma, {
    userId: input.current.user.id,
    eventType: "STEP_UP_SUCCESS",
    ipAddress: input.ip,
    userAgent: input.userAgent,
  });
  return { token };
}
