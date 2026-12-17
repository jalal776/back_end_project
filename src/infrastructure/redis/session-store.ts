import type Redis from "ioredis";
import { callRedis } from "@/infrastructure/redis/client";
import { redisKeys } from "@/infrastructure/redis/keys";

export type RedisSession = {
  userId: number;
  sessionId: string;
  lastVerifiedAt: number;
  createdAt: number;
  absoluteExp: number;
  passwordPromptShown: boolean;
  activityTouch: number;
};

// why: Redis is the live source of truth, so a missing key means the session is not active.
export async function readRedisSession(redis: Redis, tokenHash: string): Promise<RedisSession | null> {
  const raw = await callRedis(() => redis.get(redisKeys.session(tokenHash)));
  if (!raw) return null;
  const parsed = JSON.parse(raw) as RedisSession;
  const userId = Number(parsed.userId);
  if (!Number.isInteger(userId) || userId < 1 || !parsed.sessionId) return null;
  return { ...parsed, userId };
}

// why: idle timeout is capped by the absolute lifetime already stored on the session.
export async function saveRedisSession(
  redis: Redis,
  input: { tokenHash: string; session: RedisSession; idleMs: number },
): Promise<void> {
  const ttl = Math.min(input.idleMs, input.session.absoluteExp - Date.now());
  if (ttl <= 0) throw new Error("Session absolute lifetime has passed");
  await callRedis(async () => {
    const multi = redis.multi();
    multi.set(redisKeys.session(input.tokenHash), JSON.stringify(input.session), "PX", ttl);
    multi.sadd(redisKeys.userSessions(input.session.userId), input.tokenHash);
    multi.expire(redisKeys.userSessions(input.session.userId), Math.ceil((input.session.absoluteExp - Date.now()) / 1000));
    const result = await multi.exec();
    if (!result) throw new Error("Redis transaction failed");
  });
}

// why: a validated request slides the idle timer and can record a newer activity touch.
export async function refreshRedisSession(
  redis: Redis,
  input: { tokenHash: string; session: RedisSession; idleMs: number; nowMs: number },
): Promise<boolean> {
  const ttl = Math.min(input.idleMs, input.session.absoluteExp - input.nowMs);
  if (ttl <= 0) {
    await deleteRedisSession(redis, input.tokenHash, input.session.userId);
    return false;
  }
  await callRedis(() => redis.set(redisKeys.session(input.tokenHash), JSON.stringify(input.session), "PX", ttl));
  return true;
}

// why: revocation has to remove both the session payload and the per-user index entry.
export async function deleteRedisSession(redis: Redis, tokenHash: string, userId: number): Promise<void> {
  await callRedis(async () => {
    await redis.del(redisKeys.session(tokenHash));
    await redis.srem(redisKeys.userSessions(userId), tokenHash);
  });
}

// why: logout-all and password reset need every live hash, not only the current cookie.
export async function deleteAllUserSessions(redis: Redis, userId: number): Promise<void> {
  await callRedis(async () => {
    const hashes = await redis.smembers(redisKeys.userSessions(userId));
    if (hashes.length > 0) {
      await redis.del(...hashes.map((hash) => redisKeys.session(hash)));
    }
    await redis.del(redisKeys.userSessions(userId));
  });
}

// why: the device list hides sessions whose idle key has already disappeared.
export async function redisSessionExists(redis: Redis, tokenHash: string): Promise<boolean> {
  const count = await callRedis(() => redis.exists(redisKeys.session(tokenHash)));
  return count === 1;
}
