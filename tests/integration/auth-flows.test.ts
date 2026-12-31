import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RedisContainer, type StartedRedisContainer } from "@testcontainers/redis";
import { AuthError } from "@/domain/errors/auth-error";
import { MockSmsProvider } from "@/infrastructure/sms/mock-sms-provider";
import { resetEnvCache, type Env } from "@/config/env";
import type { AuthDeps } from "@/application/auth/deps";
import type { PrismaClient } from "@/generated/prisma/client";
import type Redis from "ioredis";

function dockerUp(): boolean {
  try {
    execSync("docker info", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!dockerUp())("auth flows against PostgreSQL and Redis", () => {
  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let prisma: PrismaClient;
  let redis: Redis;
  let sms: MockSmsProvider;
  let clock = new Date("2026-12-16T12:00:00.000Z");

  function deps(): AuthDeps {
    return {
      prisma,
      redis,
      sms,
      env: env(),
      now: () => clock,
    };
  }

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer("postgres:18.4").start();
    redisContainer = await new RedisContainer("redis:8").start();
    process.env.DATABASE_URL = postgres.getConnectionUri();
    process.env.REDIS_URL = redisContainer.getConnectionUrl();
    process.env.SESSION_HMAC_SECRET = "s".repeat(40);
    process.env.CSRF_SIGNING_SECRET = "c".repeat(40);
    process.env.OTP_HMAC_SECRET = "o".repeat(40);
    process.env.APP_URL = "http://localhost:3000";
    process.env = { ...process.env, NODE_ENV: "test" };
    process.env.SMS_PROVIDER_DRIVER = "mock";
    process.env.CAPTCHA_ENABLED = "false";
    process.env.ZARINPAL_MERCHANT_ID = "00000000-0000-4000-8000-000000000000";
    process.env.ZARINPAL_SANDBOX = "true";
    process.env.PAYMENT_CALLBACK_HMAC_SECRET = "p".repeat(40);
    process.env.REFUND_CARD_SECRET = "r".repeat(40);
    process.env.PAYMENT_CALLBACK_BASE_URL = "http://localhost:3000";
    resetEnvCache();
    execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
    const databaseUrl = process.env.DATABASE_URL;
    const redisUrl = process.env.REDIS_URL;
    if (!databaseUrl || !redisUrl) throw new Error("Test database URLs are missing");
    const db = await import("@/infrastructure/db/prisma");
    const redisModule = await import("@/infrastructure/redis/client");
    prisma = db.createPrismaClient(databaseUrl);
    redis = redisModule.createRedisClient(redisUrl);
    sms = new MockSmsProvider("test");
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    redis?.disconnect();
    await redisContainer?.stop();
    await postgres?.stop();
  });

  it("registers once under concurrency and shows the password prompt once per OTP session", async () => {
    const phone = "09120000000";
    const { sendLoginOtp, verifyLoginOtp } = await import("@/application/auth/login-otp");
    const { registerOrLoadUser } = await import("@/application/auth/accounts");
    await Promise.all([registerOrLoadUser(deps(), { phone }), registerOrLoadUser(deps(), { phone })]);
    expect(await prisma.user.count({ where: { phone } })).toBe(1);

    await redis.del(`auth:otp-cd:LOGIN:${phone}`);
    await sendLoginOtp(deps(), { phone, ip: "10.0.0.1", userAgent: "test" });
    const code = sms.sent.at(-1)?.code ?? "";
    const first = await verifyLoginOtp(deps(), { phone, code, ip: "10.0.0.1", userAgent: "test" });
    expect(first.passwordPrompt.shouldShow).toBe(true);
    expect(first.user.phone).toBe("0912***0000");

    const { dismissPasswordPrompt, } = await import("@/application/auth/prompt");
    const { getCurrentSession } = await import("@/application/auth/sessions");
    const current = await getCurrentSession(deps(), first.token);
    expect(current?.state.passwordPromptShown).toBe(true);
    await dismissPasswordPrompt(deps(), current!);

    sms.sent.length = 0;
    await redis.del(`auth:otp-cd:LOGIN:${phone}`);
    await sendLoginOtp(deps(), { phone, ip: "10.0.0.2", userAgent: "test" });
    const secondCode = sms.sent.at(-1)?.code ?? "";
    const second = await verifyLoginOtp(deps(), { phone, code: secondCode, ip: "10.0.0.2", userAgent: "test" });
    expect(second.passwordPrompt.shouldShow).toBe(false);

    clock = new Date(clock.getTime() + 31 * 24 * 60 * 60 * 1000);
    sms.sent.length = 0;
    await redis.del(`auth:otp-cd:LOGIN:${phone}`);
    await sendLoginOtp(deps(), { phone, ip: "10.0.0.3", userAgent: "test" });
    const thirdCode = sms.sent.at(-1)?.code ?? "";
    const third = await verifyLoginOtp(deps(), { phone, code: thirdCode, ip: "10.0.0.3", userAgent: "test" });
    expect(third.passwordPrompt.shouldShow).toBe(true);

    await expect(
      verifyLoginOtp(deps(), { phone, code: thirdCode, ip: "10.0.0.3", userAgent: "test" }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("stores a Crockford invite code and records referredById only for a new account", async () => {
    const { sendLoginOtp, verifyLoginOtp } = await import("@/application/auth/login-otp");
    const referrerPhone = "09123330001";
    const inviteePhone = "09123330002";
    await redis.del(`auth:otp-cd:LOGIN:${referrerPhone}`);
    await sendLoginOtp(deps(), { phone: referrerPhone, ip: "10.2.0.1", userAgent: "test" });
    const referrerLogin = await verifyLoginOtp(deps(), {
      phone: referrerPhone,
      code: sms.sent.at(-1)?.code ?? "",
      ip: "10.2.0.1",
      userAgent: "test",
    });
    const referrer = await prisma.user.findUniqueOrThrow({ where: { phone: referrerPhone } });
    expect(referrer.referralCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}$/);
    expect(referrerLogin.user.referralCode).toBe(referrer.referralCode);

    await redis.del(`auth:otp-cd:LOGIN:${inviteePhone}`);
    await sendLoginOtp(deps(), { phone: inviteePhone, ip: "10.2.0.2", userAgent: "test" });
    await verifyLoginOtp(deps(), {
      phone: inviteePhone,
      code: sms.sent.at(-1)?.code ?? "",
      ip: "10.2.0.2",
      userAgent: "test",
      referralCode: referrer.referralCode?.toLowerCase(),
    });
    const invitee = await prisma.user.findUniqueOrThrow({ where: { phone: inviteePhone } });
    expect(invitee.referredById).toBe(referrer.id);
    expect(invitee.referralCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}$/);

    await redis.del(`auth:otp-cd:LOGIN:${inviteePhone}`);
    await sendLoginOtp(deps(), { phone: inviteePhone, ip: "10.2.0.3", userAgent: "test" });
    await verifyLoginOtp(deps(), {
      phone: inviteePhone,
      code: sms.sent.at(-1)?.code ?? "",
      ip: "10.2.0.3",
      userAgent: "test",
      referralCode: "ZZZZZ",
    });
    const unchanged = await prisma.user.findUniqueOrThrow({ where: { phone: inviteePhone } });
    expect(unchanged.referredById).toBe(referrer.id);
  });

  it("does not create an account for a bad password and sets the first password only once", async () => {
    const phone = "09121111111";
    const { loginWithPassword, setInitialPassword } = await import("@/application/auth/login-password");
    await expect(
      loginWithPassword(deps(), { phone, password: "not-a-common-secret", ip: "10.1.0.1", userAgent: null }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(await prisma.user.findUnique({ where: { phone } })).toBeNull();

    const user = await prisma.user.create({ data: { phone, phoneVerifiedAt: clock, status: "ACTIVE" } });
    const passwordA = "horse battery staple";
    const passwordB = "another fine passphrase";
    const results = await Promise.allSettled([
      setInitialPassword(deps(), { userId: user.id, newPassword: passwordA }).then(() => passwordA),
      setInitialPassword(deps(), { userId: user.id, newPassword: passwordB }).then(() => passwordB),
    ]);
    const winners = results.filter((result) => result.status === "fulfilled");
    expect(winners).toHaveLength(1);
    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(saved.passwordHash).toBeTruthy();
    const winningPassword = winners[0].status === "fulfilled" ? winners[0].value : passwordA;

    const login = await loginWithPassword(deps(), {
      phone,
      password: winningPassword,
      ip: "10.1.0.1",
      userAgent: null,
    });
    expect(login.passwordPrompt.shouldShow).toBe(false);
  });
});

function env(): Env {
  return {
    DATABASE_URL: process.env.DATABASE_URL ?? "",
    REDIS_URL: process.env.REDIS_URL ?? "",
    SESSION_HMAC_SECRET: process.env.SESSION_HMAC_SECRET ?? "",
    CSRF_SIGNING_SECRET: process.env.CSRF_SIGNING_SECRET ?? "",
    OTP_HMAC_SECRET: process.env.OTP_HMAC_SECRET ?? "",
    SMS_PROVIDER_DRIVER: "mock",
    SMS_PROVIDER_API_KEY: "",
    SMS_PROVIDER_BASE_URL: "",
    SMS_SENDER_NUMBER: "",
    APP_URL: "http://localhost:3000",
    NODE_ENV: "test",
    TRUSTED_PROXY_IP_HEADER: "x-real-ip",
    TRUSTED_PROXY_SECRET: "",
    DOCS_ENABLED: true,
    OTP_TTL_SECONDS: 120,
    OTP_RESEND_COOLDOWN_SECONDS: 0,
    OTP_MAX_ATTEMPTS: 5,
    OTP_MAX_SENDS_PER_WINDOW: 10,
    OTP_SEND_WINDOW_SECONDS: 900,
    OTP_FAIL_24H_MAX: 15,
    SESSION_IDLE_SECONDS: 1800,
    SESSION_ABSOLUTE_SECONDS: 2_592_000,
    SESSION_MAX_CONCURRENT: 10,
    STEP_UP_FRESHNESS_SECONDS: 900,
    PASSWORD_FAIL_MAX_PER_PHONE: 5,
    PASSWORD_FAIL_MAX_PER_IP: 20,
    PASSWORD_FAIL_WINDOW_SECONDS: 900,
    SMS_DAILY_CAP_GLOBAL: 1000,
    SMS_DAILY_CAP_PER_PHONE: 10,
    PASSWORD_PROMPT_SNOOZE_DAYS: 30,
    AUDIT_RETENTION_DAYS: 90,
    ARGON2_MEMORY_KIB: 19456,
    ARGON2_TIME_COST: 2,
    ARGON2_PARALLELISM: 1,
    RESET_TOKEN_TTL_SECONDS: 600,
    CAPTCHA_AFTER_SENDS: 2,
    CAPTCHA_ENABLED: false,
    TURNSTILE_SECRET_KEY: "",
    TURNSTILE_SITE_KEY: "",
    ZARINPAL_MERCHANT_ID: "00000000-0000-4000-8000-000000000000",
    ZARINPAL_SANDBOX: true,
    PAYMENT_CALLBACK_HMAC_SECRET: "p".repeat(40),
    REFUND_CARD_SECRET: "r".repeat(40),
    PAYMENT_CALLBACK_BASE_URL: "http://localhost:3000",
    PAYMENT_INITIATE_MAX_PER_WINDOW: 10,
    PAYMENT_CALLBACK_MAX_PER_WINDOW: 60,
    PAYMENT_RATE_WINDOW_SECONDS: 900,
  };
}
