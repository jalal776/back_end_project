import "dotenv/config";
import { createRedisClient } from "../src/infrastructure/redis/client";
import { getEnv } from "../src/config/env";

// why: the process manager can probe Redis without opening an HTTP route.
async function main(): Promise<void> {
  const redis = createRedisClient(getEnv().REDIS_URL);
  try {
    const reply = await redis.ping();
    if (reply !== "PONG") throw new Error("unexpected ping");
    console.log(JSON.stringify({ redis: "ok" }));
  } finally {
    redis.disconnect();
  }
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "Error";
  console.error(JSON.stringify({ alert: "auth.redis_unhealthy", name }));
  process.exit(1);
});
