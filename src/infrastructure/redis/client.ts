import Redis from "ioredis";
import { getEnv } from "@/config/env";
import { AuthError } from "@/domain/errors/auth-error";
import { alert } from "@/infrastructure/alert";

const REDIS_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "NR_CLOSED",
  "CONNECTION_BROKEN",
]);

let singleton: Redis | null = null;

// why: auth state must fail closed when Redis cannot answer, never fall open.
export function isRedisFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String(error.code) : "";
  if (REDIS_CODES.has(code)) return true;
  const message = error.message.toLowerCase();
  return (
    message.includes("connection is closed") ||
    message.includes("stream isn't writeable") ||
    message.includes("enableofflinequeue") ||
    message.includes("oom") ||
    message.includes("max retries")
  );
}

// why: every Redis command shares one mapping onto the public 503 response.
export async function callRedis<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AuthError) throw error;
    if (isRedisFailure(error)) {
      alert("auth.service_unavailable", { dependency: "redis" });
      throw new AuthError("SERVICE_UNAVAILABLE", 30);
    }
    throw error;
  }
}

// why: the app process keeps one client; tests can pass a different client in deps.
export function createRedisClient(url: string): Redis {
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2_000,
    retryStrategy: (times) => Math.min(times * 200, 2_000),
  });
  client.on("error", () => {
    // Command failures are handled by callRedis. This avoids an unhandled error event.
  });
  return client;
}

// why: route handlers should not each open a connection.
export function getRedis(): Redis {
  if (!singleton) singleton = createRedisClient(getEnv().REDIS_URL);
  return singleton;
}
