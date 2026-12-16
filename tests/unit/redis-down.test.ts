import type { PrismaClient } from "@/generated/prisma/client";
import { afterEach, describe, expect, it } from "vitest";
import { AuthError } from "@/domain/errors/auth-error";
import { createRedisClient } from "@/infrastructure/redis/client";
import { issueOtp } from "@/application/auth/otp-flow";
import type { AuthDeps } from "@/application/auth/deps";
import type { Env } from "@/config/env";

const env = {
  OTP_FAIL_24H_MAX: 15,
  OTP_RESEND_COOLDOWN_SECONDS: 60,
  OTP_SEND_WINDOW_SECONDS: 900,
  OTP_MAX_SENDS_PER_WINDOW: 3,
  CAPTCHA_ENABLED: false,
  SMS_DAILY_CAP_GLOBAL: 1000,
  SMS_DAILY_CAP_PER_PHONE: 10,
  OTP_MAX_ATTEMPTS: 5,
  OTP_TTL_SECONDS: 120,
  OTP_HMAC_SECRET: "o".repeat(32),
} as Env;

describe("redis outage", () => {
  const clients: Array<{ disconnect: () => void }> = [];

  afterEach(() => {
    for (const client of clients) client.disconnect();
    clients.length = 0;
  });

  it("does not pretend an OTP was sent when Redis is down", async () => {
    const redis = createRedisClient("redis://127.0.0.1:1");
    clients.push(redis);
    const deps = {
      redis,
      prisma: {} as PrismaClient,
      sms: { async sendOtp() { throw new Error("should not send"); } },
      env,
      now: () => new Date(),
    } satisfies AuthDeps;

    await expect(
      issueOtp(deps, {
        phone: "09123456789",
        purpose: "LOGIN",
        ip: "127.0.0.1",
        userAgent: null,
        auditEvent: "LOGIN_OTP_SENT",
        deliver: true,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", status: 503 });
    await expect(issueOtp(deps, {
      phone: "09123456789",
      purpose: "LOGIN",
      ip: "127.0.0.1",
      userAgent: null,
      auditEvent: "LOGIN_OTP_SENT",
      deliver: true,
    })).rejects.toBeInstanceOf(AuthError);
  });
});
