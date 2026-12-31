import type { AuthEventType } from "@/generated/prisma/client";
import { AuthError } from "@/domain/errors/auth-error";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { alert } from "@/infrastructure/alert";
import { verifyTurnstile } from "@/infrastructure/captcha/turnstile";
import { hmacSha256Hex } from "@/infrastructure/crypto/hmac";
import { randomOtpCode } from "@/infrastructure/crypto/random";
import {
  assertOtpNotLocked,
  consumeOtp,
  currentSendCount,
  deleteOtp,
  incrementOtpFailures,
  otpCooldownRemaining,
  saveOtp,
  startOtpCooldown,
  type OtpPurpose,
} from "@/infrastructure/redis/otp-store";
import { releaseSmsCap, reserveSmsCap, sendWindowWaitSeconds, takeSendSlots } from "@/infrastructure/redis/rate-limit";
import type { AuthDeps } from "@/application/auth/deps";

export type IssueOtpInput = {
  phone: string;
  purpose: OtpPurpose;
  ip: string;
  userAgent: string | null;
  captchaToken?: string | null;
  userId?: number | null;
  auditEvent: AuthEventType;
  deliver: boolean;
};

// why: the digest binds the code to one phone and one purpose so it cannot be reused elsewhere.
export function otpDigest(secret: string, phone: string, purpose: OtpPurpose, code: string): string {
  return hmacSha256Hex(secret, `${phone}|${purpose}|${code}`);
}

// why: every send path shares cooldown, caps, and provider failure cleanup.
export async function issueOtp(deps: AuthDeps, input: IssueOtpInput): Promise<void> {
  await assertOtpNotLocked(deps.redis, input.phone, deps.env.OTP_FAIL_24H_MAX);
  const cooldown = await otpCooldownRemaining(deps.redis, { purpose: input.purpose, phone: input.phone });
  if (cooldown > 0) throw new AuthError("RESEND_COOLDOWN", cooldown);
  await assertCaptcha(deps, input);
  const allowed = await takeSendSlots(deps.redis, {
    phone: input.phone,
    ip: input.ip,
    windowMs: deps.env.OTP_SEND_WINDOW_SECONDS * 1000,
    phoneMax: deps.env.OTP_MAX_SENDS_PER_WINDOW,
    ipMax: deps.env.OTP_MAX_SENDS_PER_WINDOW,
  });
  if (!allowed) {
    await writeAudit(deps.prisma, {
      userId: input.userId,
      eventType: "RATE_LIMITED",
      ipAddress: input.ip,
      userAgent: input.userAgent,
      metadata: { phone: input.phone, purpose: input.purpose },
    });
    throw new AuthError("RATE_LIMITED", await sendWindowWaitSeconds(deps.redis, { phone: input.phone, ip: input.ip }));
  }
  if (!input.deliver) {
    await startOtpCooldown(deps.redis, {
      purpose: input.purpose,
      phone: input.phone,
      seconds: deps.env.OTP_RESEND_COOLDOWN_SECONDS,
    });
    return;
  }

  const date = deps.now().toISOString().slice(0, 10);
  const reserved = await reserveSmsCap(deps.redis, {
    phone: input.phone,
    date,
    globalMax: deps.env.SMS_DAILY_CAP_GLOBAL,
    phoneMax: deps.env.SMS_DAILY_CAP_PER_PHONE,
  });
  if (reserved < 0) throw new AuthError("SMS_CAP_EXCEEDED");
  const threshold = Math.ceil(deps.env.SMS_DAILY_CAP_GLOBAL * 0.8);
  if (reserved === threshold) alert("auth.sms_volume", { date, count: reserved });

  const code = randomOtpCode();
  await saveOtp(deps.redis, {
    purpose: input.purpose,
    phone: input.phone,
    digest: otpDigest(deps.env.OTP_HMAC_SECRET, input.phone, input.purpose, code),
    attempts: deps.env.OTP_MAX_ATTEMPTS,
    ttlSeconds: deps.env.OTP_TTL_SECONDS,
  });
  try {
    await deps.sms.sendOtp({
      phone: input.phone,
      code,
      purpose: input.purpose,
      expiresInSeconds: deps.env.OTP_TTL_SECONDS,
    });
  } catch (error) {
    await deleteOtp(deps.redis, { purpose: input.purpose, phone: input.phone });
    await releaseSmsCap(deps.redis, { phone: input.phone, date });
    await writeAudit(deps.prisma, {
      userId: input.userId,
      eventType: "SMS_SEND_FAILED",
      ipAddress: input.ip,
      userAgent: input.userAgent,
      metadata: { phone: input.phone, purpose: input.purpose },
    });
    if (error instanceof AuthError) throw error;
    throw new AuthError("SMS_SEND_FAILED");
  }
  await startOtpCooldown(deps.redis, {
    purpose: input.purpose,
    phone: input.phone,
    seconds: deps.env.OTP_RESEND_COOLDOWN_SECONDS,
  });
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: input.auditEvent,
    ipAddress: input.ip,
    userAgent: input.userAgent,
    metadata: { phone: input.phone, purpose: input.purpose },
  });
}

// why: a wrong code is consumed atomically and also counts toward the 24-hour lock.
export async function consumeOtpOrThrow(
  deps: AuthDeps,
  input: { phone: string; purpose: OtpPurpose; code: string; userId?: number | null; failureEvent: AuthEventType },
): Promise<void> {
  await assertOtpNotLocked(deps.redis, input.phone, deps.env.OTP_FAIL_24H_MAX);
  const result = await consumeOtp(deps.redis, {
    purpose: input.purpose,
    phone: input.phone,
    digest: otpDigest(deps.env.OTP_HMAC_SECRET, input.phone, input.purpose, input.code),
  });
  if (result === "ok") return;
  if (result === "expired") throw new AuthError("OTP_EXPIRED");
  const failures = await incrementOtpFailures(deps.redis, input.phone);
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: failures >= deps.env.OTP_FAIL_24H_MAX || result === "exhausted" ? "OTP_LOCKED" : input.failureEvent,
    metadata: { phone: input.phone, purpose: input.purpose },
  });
  if (failures >= deps.env.OTP_FAIL_24H_MAX || result === "exhausted") {
    throw new AuthError("OTP_LOCKED", 60);
  }
  throw new AuthError("OTP_INVALID");
}

// why: captcha is skipped until the phone looks noisy, and a missing production secret fails closed.
async function assertCaptcha(deps: AuthDeps, input: IssueOtpInput): Promise<void> {
  if (!deps.env.CAPTCHA_ENABLED) return;
  const sent = await currentSendCount(deps.redis, input.phone);
  if (sent < deps.env.CAPTCHA_AFTER_SENDS) return;
  if (!deps.env.TURNSTILE_SECRET_KEY) throw new AuthError("SERVICE_UNAVAILABLE", 30);
  if (!input.captchaToken) throw new AuthError("CAPTCHA_REQUIRED");
  const passed = await verifyTurnstile({
    secret: deps.env.TURNSTILE_SECRET_KEY,
    token: input.captchaToken,
    ip: input.ip,
  });
  if (!passed) throw new AuthError("CAPTCHA_FAILED");
}
