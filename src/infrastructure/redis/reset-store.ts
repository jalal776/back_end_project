import type Redis from "ioredis";
import { callRedis } from "@/infrastructure/redis/client";
import { redisKeys } from "@/infrastructure/redis/keys";

// why: the reset credential is single-use and lives only as a hash.
export async function saveResetToken(
  redis: Redis,
  input: { tokenHash: string; userId: string; ttlSeconds: number },
): Promise<void> {
  await callRedis(() => redis.set(redisKeys.reset(input.tokenHash), input.userId, "EX", input.ttlSeconds));
}

// why: GETDEL makes a second reset with the same token fail even under concurrency.
export async function consumeResetToken(redis: Redis, tokenHash: string): Promise<string | null> {
  const value = await callRedis(() => redis.getdel(redisKeys.reset(tokenHash)));
  return value;
}
