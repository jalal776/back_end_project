import type Redis from "ioredis";
import type { Env } from "@/config/env";
import { getEnv } from "@/config/env";
import { getPrisma } from "@/infrastructure/db/prisma";
import { getRedis } from "@/infrastructure/redis/client";
import { createSmsProvider } from "@/infrastructure/sms/create-sms-provider";
import type { SmsProvider } from "@/infrastructure/sms/sms-provider";
import type { PrismaClient } from "@/generated/prisma/client";

export type AuthDeps = {
  prisma: PrismaClient;
  redis: Redis;
  sms: SmsProvider;
  env: Env;
  now: () => Date;
};

// why: routes share one composition root, while tests pass their own database and Redis.
export function getDeps(): AuthDeps {
  const env = getEnv();
  return {
    prisma: getPrisma(),
    redis: getRedis(),
    sms: createSmsProvider(env),
    env,
    now: () => new Date(),
  };
}

// why: Argon2id parameters stay next to the env so every hash uses the same cost.
export function argonParams(env: Env): { memoryCost: number; timeCost: number; parallelism: number } {
  return {
    memoryCost: env.ARGON2_MEMORY_KIB,
    timeCost: env.ARGON2_TIME_COST,
    parallelism: env.ARGON2_PARALLELISM,
  };
}
