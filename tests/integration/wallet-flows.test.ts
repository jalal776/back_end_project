import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RedisContainer, type StartedRedisContainer } from "@testcontainers/redis";
import { MockSmsProvider } from "@/infrastructure/sms/mock-sms-provider";
import { MockZarinpalGateway } from "@/infrastructure/zarinpal/mock-zarinpal-gateway";
import { resetEnvCache, type Env } from "@/config/env";
import type { WalletDeps } from "@/application/wallet/deps";
import type { PrismaClient } from "@/generated/prisma/client";
import type Redis from "ioredis";
import { createWallet, getWalletBalance, listWallets } from "@/application/wallet/wallets";
import { initiatePayment } from "@/application/wallet/initiate";
import { handlePaymentCallback } from "@/application/wallet/callback";
import { reverseGatewayCredit } from "@/application/wallet/reverse";
import { createRefundRequest, listRefundRequests } from "@/application/wallet/refund";
import { reconcileUnverifiedPayments } from "@/application/wallet/reconcile";
import { signCallback } from "@/infrastructure/crypto/callback-hmac";

function dockerUp(): boolean {
  try {
    execSync("docker info", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(!dockerUp())("wallet flows against PostgreSQL and Redis", () => {
  let postgres: StartedPostgreSqlContainer;
  let redisContainer: StartedRedisContainer;
  let prisma: PrismaClient;
  let redis: Redis;
  let zarinpal: MockZarinpalGateway;
  const clock = new Date("2026-12-18T12:00:00.000Z");

  function deps(): WalletDeps {
    return {
      prisma,
      redis,
      sms: new MockSmsProvider("test"),
      zarinpal,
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
    execSync(`"${process.execPath}" ./node_modules/prisma/build/index.js migrate deploy`, {
      stdio: "inherit",
      env: process.env,
    });
    const databaseUrl = process.env.DATABASE_URL;
    const redisUrl = process.env.REDIS_URL;
    if (!databaseUrl || !redisUrl) throw new Error("Test database URLs are missing");
    const db = await import("@/infrastructure/db/prisma");
    const redisModule = await import("@/infrastructure/redis/client");
    prisma = db.createPrismaClient(databaseUrl);
    redis = redisModule.createRedisClient(redisUrl);
    zarinpal = new MockZarinpalGateway();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    redis?.disconnect();
    await redisContainer?.stop();
    await postgres?.stop();
  });

  it("creates wallets, credits once, and rejects a foreign owner", async () => {
    zarinpal = new MockZarinpalGateway();
    const owner = await prisma.user.create({ data: { phone: "09120000001", status: "ACTIVE" } });
    const stranger = await prisma.user.create({ data: { phone: "09120000002", status: "ACTIVE" } });
    const wallet = await createWallet(deps(), { userId: owner.id, displayName: "اصلی" });
    expect((await listWallets(deps(), owner.id)).map((row) => row.id)).toContain(wallet.id);

    zarinpal.nextAuthority = "S000000000000000000000000000000101";
    const started = await initiatePayment(deps(), {
      userId: owner.id,
      phone: owner.phone,
      amount: 5000,
      description: "شارژ آزمایشی",
      teamId: wallet.id,
    });
    const attempt = await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: started.attemptId } });
    const signature = signCallback(env().PAYMENT_CALLBACK_HMAC_SECRET, {
      attemptId: attempt.id,
      amount: attempt.amount,
      salt: attempt.salt ?? "",
    });

    const first = await handlePaymentCallback(deps(), {
      authority: attempt.sessionToken,
      status: "OK",
      signature,
      ip: "10.9.0.1",
    });
    expect(first).toEqual({ payment: "success", code: "OK" });
    expect((await getWalletBalance(deps(), { userId: owner.id, teamId: wallet.id })).available).toBe("5000");

    zarinpal.verifyResult = {
      ok: true,
      code: 101,
      refId: "201",
      maskedPan: "502229******5995",
      hashedPan: "ABC",
      fee: BigInt(0),
      amount: BigInt(5000),
    };
    const second = await handlePaymentCallback(deps(), {
      authority: attempt.sessionToken,
      status: "OK",
      signature,
      ip: "10.9.0.1",
    });
    expect(second.payment).toBe("success");
    expect(await prisma.transaction.count({ where: { teamId: wallet.id, type: "GatewayCredit" } })).toBe(1);

    await expect(getWalletBalance(deps(), { userId: stranger.id, teamId: wallet.id })).rejects.toMatchObject({
      code: "WALLET_NOT_FOUND",
    });
    await expect(
      initiatePayment(deps(), {
        userId: stranger.id,
        phone: stranger.phone,
        amount: 5000,
        description: "شارژ غیرمجاز",
        teamId: wallet.id,
      }),
    ).rejects.toMatchObject({ code: "TEAM_FORBIDDEN" });
  });

  it("does not credit NOK, a bad signature, or an amount mismatch", async () => {
    zarinpal = new MockZarinpalGateway();
    const owner = await prisma.user.create({ data: { phone: "09120000003", status: "ACTIVE" } });
    const wallet = await createWallet(deps(), { userId: owner.id, displayName: "دوم" });

    zarinpal.nextAuthority = "S000000000000000000000000000000201";
    const nokStart = await initiatePayment(deps(), {
      userId: owner.id,
      phone: owner.phone,
      amount: 2000,
      description: "لغو",
      teamId: wallet.id,
    });
    const nokAttempt = await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: nokStart.attemptId } });
    const nokSig = signCallback(env().PAYMENT_CALLBACK_HMAC_SECRET, {
      attemptId: nokAttempt.id,
      amount: nokAttempt.amount,
      salt: nokAttempt.salt ?? "",
    });
    const nok = await handlePaymentCallback(deps(), {
      authority: nokAttempt.sessionToken,
      status: "NOK",
      signature: nokSig,
      ip: "10.9.0.2",
    });
    expect(nok.payment).toBe("failed");
    expect((await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: nokAttempt.id } })).status).toBe("failed");

    zarinpal.nextAuthority = "S000000000000000000000000000000202";
    const badStart = await initiatePayment(deps(), {
      userId: owner.id,
      phone: owner.phone,
      amount: 2000,
      description: "امضا",
      teamId: wallet.id,
    });
    const badAttempt = await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: badStart.attemptId } });
    const bad = await handlePaymentCallback(deps(), {
      authority: badAttempt.sessionToken,
      status: "OK",
      signature: "not-a-valid-signature",
      ip: "10.9.0.2",
    });
    expect(bad.code).toBe("INVALID_CALLBACK_SIGNATURE");
    expect((await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: badAttempt.id } })).status).toBe("pending");

    zarinpal.nextAuthority = "S000000000000000000000000000000203";
    zarinpal.verifyResult = { ok: false, kind: "rejected", code: -50, amount: null };
    const mismatchStart = await initiatePayment(deps(), {
      userId: owner.id,
      phone: owner.phone,
      amount: 2000,
      description: "مبلغ",
      teamId: wallet.id,
    });
    const mismatchAttempt = await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: mismatchStart.attemptId } });
    const mismatchSig = signCallback(env().PAYMENT_CALLBACK_HMAC_SECRET, {
      attemptId: mismatchAttempt.id,
      amount: mismatchAttempt.amount,
      salt: mismatchAttempt.salt ?? "",
    });
    const mismatch = await handlePaymentCallback(deps(), {
      authority: mismatchAttempt.sessionToken,
      status: "OK",
      signature: mismatchSig,
      ip: "10.9.0.2",
    });
    expect(mismatch.code).toBe("AMOUNT_MISMATCH");
    expect(await prisma.transaction.count({ where: { teamId: wallet.id } })).toBe(0);
  });

  it("reverses a credit, rolls back a gateway rejection, and keeps reverse_pending", async () => {
    zarinpal = new MockZarinpalGateway();
    const owner = await prisma.user.create({ data: { phone: "09120000004", status: "ACTIVE" } });
    const wallet = await createWallet(deps(), { userId: owner.id, displayName: "سوم" });
    const creditId = await chargeWallet(owner.id, owner.phone, wallet.id, "S000000000000000000000000000000301", 8000);

    zarinpal.reverseResult = { ok: false, kind: "rejected", code: -62 };
    await expect(reverseGatewayCredit(deps(), { userId: owner.id, transactionId: creditId })).rejects.toMatchObject({
      code: "GATEWAY_REJECTED",
    });
    expect((await getWalletBalance(deps(), { userId: owner.id, teamId: wallet.id })).available).toBe("8000");
    expect(await prisma.transaction.count({ where: { gatewayAttemptId: { not: null }, type: "Reverse" } })).toBe(0);

    zarinpal.reverseResult = { ok: false, kind: "unavailable", code: null };
    const pending = await reverseGatewayCredit(deps(), { userId: owner.id, transactionId: creditId });
    expect(pending).toEqual({ reversed: false, pending: true });
    expect((await getWalletBalance(deps(), { userId: owner.id, teamId: wallet.id })).available).toBe("0");

    const owner2 = await prisma.user.create({ data: { phone: "09120000005", status: "ACTIVE" } });
    const wallet2 = await createWallet(deps(), { userId: owner2.id, displayName: "چهارم" });
    const credit2 = await chargeWallet(owner2.id, owner2.phone, wallet2.id, "S000000000000000000000000000000302", 3000);
    zarinpal.reverseResult = { ok: true };
    const reversed = await reverseGatewayCredit(deps(), { userId: owner2.id, transactionId: credit2 });
    expect(reversed).toEqual({ reversed: true, pending: false });
    expect((await getWalletBalance(deps(), { userId: owner2.id, teamId: wallet2.id })).available).toBe("0");
    const creditRow = await prisma.transaction.findUniqueOrThrow({ where: { id: credit2 } });
    expect(creditRow.type).toBe("GatewayCredit");
  });

  it("stores a masked refund and credits a missed callback from unverified", async () => {
    zarinpal = new MockZarinpalGateway();
    const owner = await prisma.user.create({ data: { phone: "09120000006", status: "ACTIVE" } });
    const wallet = await createWallet(deps(), { userId: owner.id, displayName: "پنجم" });
    const creditId = await chargeWallet(owner.id, owner.phone, wallet.id, "S000000000000000000000000000000401", 4000);
    const refund = await createRefundRequest(deps(), {
      userId: owner.id,
      teamId: wallet.id,
      transactionId: creditId,
      cardNumber: "5022291234565995",
    });
    expect(refund.cardNumber).toBe("502229******5995");
    const stored = await prisma.refundRequest.findFirstOrThrow({ where: { transactionId: creditId } });
    expect(stored.cardNumber).not.toBe("5022291234565995");
    expect(stored.cardNumber.includes("5022291234565995")).toBe(false);
    expect((await listRefundRequests(deps(), { userId: owner.id, teamId: wallet.id }))[0]?.cardNumber).toBe(
      "502229******5995",
    );
    await expect(
      createRefundRequest(deps(), {
        userId: owner.id,
        teamId: wallet.id,
        transactionId: creditId,
        cardNumber: "5022291234565995",
      }),
    ).rejects.toMatchObject({ code: "ALREADY_REFUNDED" });

    zarinpal.nextAuthority = "S000000000000000000000000000000402";
    const started = await initiatePayment(deps(), {
      userId: owner.id,
      phone: owner.phone,
      amount: 1500,
      description: "کال‌بک ازدست‌رفته",
      teamId: wallet.id,
    });
    zarinpal.unverified = [{ authority: "S000000000000000000000000000000402", amount: BigInt(1500) }];
    const reconciled = await reconcileUnverifiedPayments(deps());
    expect(reconciled.credited).toBe(1);
    expect((await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: started.attemptId } })).status).toBe(
      "successful",
    );
    expect((await getWalletBalance(deps(), { userId: owner.id, teamId: wallet.id })).available).toBe("5500");
  });

  async function chargeWallet(
    userId: number,
    phone: string,
    teamId: number,
    authority: string,
    amount: number,
  ): Promise<number> {
    zarinpal.nextAuthority = authority;
    zarinpal.verifyResult = null;
    const started = await initiatePayment(deps(), {
      userId,
      phone,
      amount,
      description: "شارژ",
      teamId,
    });
    const attempt = await prisma.gatewayAttempt.findUniqueOrThrow({ where: { id: started.attemptId } });
    const signature = signCallback(env().PAYMENT_CALLBACK_HMAC_SECRET, {
      attemptId: attempt.id,
      amount: attempt.amount,
      salt: attempt.salt ?? "",
    });
    await handlePaymentCallback(deps(), {
      authority: attempt.sessionToken,
      status: "OK",
      signature,
      ip: "10.9.0.8",
    });
    const credit = await prisma.transaction.findFirstOrThrow({
      where: { gatewayAttemptId: attempt.id, type: "GatewayCredit" },
    });
    return credit.id;
  }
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
