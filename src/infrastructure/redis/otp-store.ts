import type Redis from "ioredis";
import { AuthError } from "@/domain/errors/auth-error";
import { callRedis } from "@/infrastructure/redis/client";
import { redisKeys } from "@/infrastructure/redis/keys";
import { CONSUME_OTP_SCRIPT, INCR_WINDOW_SCRIPT } from "@/infrastructure/redis/scripts";

export type OtpPurpose = "LOGIN" | "PASSWORD_RESET" | "STEP_UP";

// why: a new code replaces the previous one for the same phone and purpose.
export async function saveOtp(
  redis: Redis,
  input: { purpose: OtpPurpose; phone: string; digest: string; attempts: number; ttlSeconds: number },
): Promise<void> {
  await callRedis(() =>
    redis.set(
      redisKeys.otp(input.purpose, input.phone),
      `${input.digest}|${input.attempts}`,
      "EX",
      input.ttlSeconds,
    ),
  );
}

// why: verification and deletion happen in one script so two requests cannot both consume a code.
export async function consumeOtp(
  redis: Redis,
  input: { purpose: OtpPurpose; phone: string; digest: string },
): Promise<"ok" | "expired" | "mismatch" | "exhausted"> {
  const code = await callRedis(() =>
    redis.eval(CONSUME_OTP_SCRIPT, 1, redisKeys.otp(input.purpose, input.phone), input.digest),
  );
  if (Number(code) === 1) return "ok";
  if (Number(code) === 2) return "mismatch";
  if (Number(code) === 3) return "exhausted";
  return "expired";
}

// why: a failed send must not leave a usable code behind.
export async function deleteOtp(redis: Redis, input: { purpose: OtpPurpose; phone: string }): Promise<void> {
  await callRedis(() => redis.del(redisKeys.otp(input.purpose, input.phone)));
}

// why: resend is refused while the cooldown key exists, without burning a new code.
export async function otpCooldownRemaining(
  redis: Redis,
  input: { purpose: OtpPurpose; phone: string },
): Promise<number> {
  const ttl = await callRedis(() => redis.ttl(redisKeys.otpCooldown(input.purpose, input.phone)));
  return Math.max(0, Number(ttl));
}

// why: the cooldown starts only after a code was actually handed to the provider.
export async function startOtpCooldown(
  redis: Redis,
  input: { purpose: OtpPurpose; phone: string; seconds: number },
): Promise<void> {
  await callRedis(() => redis.set(redisKeys.otpCooldown(input.purpose, input.phone), "1", "EX", input.seconds));
}

// why: the 24-hour failure cap is separate from the five tries on one code.
export async function incrementOtpFailures(redis: Redis, phone: string): Promise<number> {
  return callRedis(async () =>
    Number(await redis.eval(INCR_WINDOW_SCRIPT, 1, redisKeys.otpFail(phone), String(24 * 60 * 60 * 1000))),
  );
}

// why: send and verify both refuse a phone that has already used its daily failure budget.
export async function assertOtpNotLocked(redis: Redis, phone: string, maxFailures: number): Promise<void> {
  const state = await callRedis(async () => {
    const key = redisKeys.otpFail(phone);
    const count = Number((await redis.get(key)) ?? 0);
    const ttl = await redis.ttl(key);
    return { count, ttl: Math.max(ttl, 1) };
  });
  if (state.count >= maxFailures) throw new AuthError("OTP_LOCKED", state.ttl);
}

// why: captcha starts from the current send count, before another slot is taken.
export async function currentSendCount(redis: Redis, phone: string): Promise<number> {
  const value = await callRedis(() => redis.get(redisKeys.otpSendPhone(phone)));
  return Number(value ?? 0);
}
