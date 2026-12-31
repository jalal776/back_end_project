import type Redis from "ioredis";
import { AuthError } from "@/domain/errors/auth-error";
import { lockoutSeconds } from "@/domain/session/freshness";
import { callRedis } from "@/infrastructure/redis/client";
import { redisKeys } from "@/infrastructure/redis/keys";
import { INCR_WINDOW_SCRIPT, RESERVE_SMS_SCRIPT, TAKE_PAIR_SCRIPT } from "@/infrastructure/redis/scripts";

const SMS_KEY_TTL_MS = 25 * 60 * 60 * 1000;

// why: counters must start their TTL on the first hit, atomically with the increment.
export async function incrementWindow(redis: Redis, key: string, windowMs: number): Promise<number> {
  return callRedis(async () => {
    const value = await redis.eval(INCR_WINDOW_SCRIPT, 1, key, String(windowMs));
    return Number(value);
  });
}

// why: Retry-After must be the remaining send window, not the short resend cooldown.
export async function sendWindowWaitSeconds(redis: Redis, input: { phone: string; ip: string }): Promise<number> {
  return callRedis(async () => {
    const phoneTtl = await redis.pttl(redisKeys.otpSendPhone(input.phone));
    const ipTtl = await redis.pttl(redisKeys.otpSendIp(input.ip));
    const waitMs = Math.max(phoneTtl, ipTtl, 0);
    return Math.max(1, Math.ceil(waitMs / 1000));
  });
}

// why: phone and IP send caps have to move together so one cannot be consumed without the other.
export async function takeSendSlots(
  redis: Redis,
  input: { phone: string; ip: string; windowMs: number; phoneMax: number; ipMax: number },
): Promise<boolean> {
  return callRedis(async () => {
    const value = await redis.eval(
      TAKE_PAIR_SCRIPT,
      2,
      redisKeys.otpSendPhone(input.phone),
      redisKeys.otpSendIp(input.ip),
      String(input.windowMs),
      String(input.phoneMax),
      String(input.ipMax),
    );
    return Number(value) === 1;
  });
}

// why: daily SMS spend is reserved before the provider call and returned if sending fails.
export async function reserveSmsCap(
  redis: Redis,
  input: { phone: string; date: string; globalMax: number; phoneMax: number },
): Promise<number> {
  return callRedis(async () => {
    const value = await redis.eval(
      RESERVE_SMS_SCRIPT,
      2,
      redisKeys.smsGlobal(input.date),
      redisKeys.smsPhone(input.phone, input.date),
      String(input.globalMax),
      String(input.phoneMax),
      String(SMS_KEY_TTL_MS),
    );
    return Number(value);
  });
}

// why: a failed provider call must not permanently consume the daily cap.
export async function releaseSmsCap(redis: Redis, input: { phone: string; date: string }): Promise<void> {
  await callRedis(async () => {
    await redis.decr(redisKeys.smsGlobal(input.date));
    await redis.decr(redisKeys.smsPhone(input.phone, input.date));
  });
}

// why: password guessing gets a growing delay instead of a single fixed block.
export async function assertPasswordUnlocked(redis: Redis, input: { phone: string; ip: string }): Promise<void> {
  const wait = await callRedis(async () => {
    const phoneTtl = await redis.ttl(redisKeys.passwordLock(input.phone));
    const ipTtl = await redis.ttl(redisKeys.passwordLockIp(input.ip));
    return Math.max(phoneTtl, ipTtl, 0);
  });
  if (wait > 0) throw new AuthError("RATE_LIMITED", wait);
}

// why: phone and IP failure windows are independent, and only the phone lock grows.
export async function recordPasswordFailure(
  redis: Redis,
  input: { phone: string; ip: string; phoneMax: number; ipMax: number; windowSeconds: number },
): Promise<void> {
  await callRedis(async () => {
    const windowMs = input.windowSeconds * 1000;
    const phoneCount = Number(
      await redis.eval(INCR_WINDOW_SCRIPT, 1, redisKeys.passwordFail(input.phone), String(windowMs)),
    );
    const ipCount = Number(
      await redis.eval(INCR_WINDOW_SCRIPT, 1, redisKeys.passwordFailIp(input.ip), String(windowMs)),
    );
    if (phoneCount >= input.phoneMax) {
      const level = Number(
        await redis.eval(INCR_WINDOW_SCRIPT, 1, redisKeys.passwordLevel(input.phone), String(24 * 60 * 60 * 1000)),
      );
      await redis.set(redisKeys.passwordLock(input.phone), String(level), "EX", lockoutSeconds(level));
    }
    if (ipCount >= input.ipMax) {
      await redis.set(redisKeys.passwordLockIp(input.ip), "1", "EX", input.windowSeconds);
    }
  });
}

// why: a successful password login should not keep punishing that phone.
export async function clearPasswordFailures(redis: Redis, phone: string): Promise<void> {
  await callRedis(async () => {
    await redis.del(redisKeys.passwordFail(phone), redisKeys.passwordLock(phone), redisKeys.passwordLevel(phone));
  });
}
