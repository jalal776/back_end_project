import { describe, expect, it } from "vitest";
import { parseEnv } from "@/config/env";
import { sanitizeMetadata } from "@/domain/audit/sanitize-metadata";
import { maskPhone } from "@/domain/phone/mask-phone";
import { normalizeIranMobile } from "@/domain/phone/normalize-phone";
import { assertPasswordAllowed } from "@/domain/password/password-policy";
import { shouldOfferPasswordPrompt } from "@/domain/prompt/prompt-eligibility";
import { isVerificationFresh, lockoutSeconds } from "@/domain/session/freshness";
import { AuthError } from "@/domain/errors/auth-error";
import { CROCKFORD_ALPHABET, normalizeReferralCode } from "@/domain/referral/invite-code";
import { randomReferralCode } from "@/infrastructure/crypto/random";
import { issueCsrfToken, verifyCsrfToken } from "@/infrastructure/crypto/csrf";
import { hmacSha256Hex } from "@/infrastructure/crypto/hmac";
import { originAllowed } from "@/infrastructure/crypto/origin";
import { hashPassword, verifyPassword } from "@/infrastructure/crypto/password-hasher";

const now = new Date("2026-12-16T12:00:00.000Z");

describe("phone normalization", () => {
  it("accepts the supported Iranian mobile shapes", () => {
    const expected = "09123456789";
    expect(normalizeIranMobile("09123456789")).toBe(expected);
    expect(normalizeIranMobile("+989123456789")).toBe(expected);
    expect(normalizeIranMobile("00989123456789")).toBe(expected);
    expect(normalizeIranMobile("989123456789")).toBe(expected);
    expect(normalizeIranMobile("9123456789")).toBe(expected);
    expect(normalizeIranMobile("۰۹۱۲۳۴۵۶۷۸۹")).toBe(expected);
    expect(normalizeIranMobile("٠٩١٢٣٤٥٦٧٨٩")).toBe(expected);
    expect(normalizeIranMobile("0912 345-6789")).toBe(expected);
  });

  it("rejects landlines and unknown prefixes", () => {
    expect(() => normalizeIranMobile("02123456789")).toThrow(AuthError);
    expect(() => normalizeIranMobile("09081234567")).toThrow(AuthError);
    expect(() => normalizeIranMobile("123")).toThrow(AuthError);
  });
});

describe("masking and metadata", () => {
  it("masks a canonical phone and drops secrets", () => {
    expect(maskPhone("09123456789")).toBe("0912***6789");
    expect(sanitizeMetadata({ phone: "09123456789", password: "secret", ok: true })).toEqual({
      phone: "0912***6789",
      ok: true,
    });
  });
});

describe("password policy", () => {
  it("accepts a long passphrase and blocks a common password", () => {
    expect(() => assertPasswordAllowed("correct horse battery", new Set(["password123"]))).not.toThrow();
    expect(() => assertPasswordAllowed("short", new Set())).toThrow(AuthError);
    expect(() => assertPasswordAllowed("password123", new Set(["password123"]))).toThrow(AuthError);
  });
});

describe("password prompt", () => {
  it("shows only for a passwordless OTP login outside the snooze", () => {
    expect(shouldOfferPasswordPrompt({ hasPassword: false, loginMethod: "otp", snoozeUntil: null, now })).toBe(true);
    expect(shouldOfferPasswordPrompt({ hasPassword: true, loginMethod: "otp", snoozeUntil: null, now })).toBe(false);
    expect(shouldOfferPasswordPrompt({ hasPassword: false, loginMethod: "password", snoozeUntil: null, now })).toBe(false);
    expect(
      shouldOfferPasswordPrompt({
        hasPassword: false,
        loginMethod: "otp",
        snoozeUntil: new Date(now.getTime() + 1000),
        now,
      }),
    ).toBe(false);
    expect(
      shouldOfferPasswordPrompt({
        hasPassword: false,
        loginMethod: "otp",
        snoozeUntil: new Date(now.getTime() - 1000),
        now,
      }),
    ).toBe(true);
  });
});

describe("csrf and secrets", () => {
  it("rejects a token signed with the session secret", () => {
    const csrfSecret = "c".repeat(32);
    const sessionSecret = "s".repeat(32);
    const token = issueCsrfToken(csrfSecret, now.getTime());
    expect(verifyCsrfToken(csrfSecret, token, now.getTime())).toBe(true);
    expect(verifyCsrfToken(sessionSecret, token, now.getTime())).toBe(false);
    expect(hmacSha256Hex(sessionSecret, "token")).not.toBe(hmacSha256Hex(csrfSecret, "token"));
  });

  it("requires distinct auth secrets", () => {
    const base = {
      DATABASE_URL: "postgresql://auth:auth@127.0.0.1:5432/auth",
      REDIS_URL: "redis://127.0.0.1:6379",
      APP_URL: "http://localhost:3000",
      NODE_ENV: "test" as const,
      SESSION_HMAC_SECRET: "s".repeat(32),
      CSRF_SIGNING_SECRET: "c".repeat(32),
      OTP_HMAC_SECRET: "o".repeat(32),
      ZARINPAL_MERCHANT_ID: "00000000-0000-4000-8000-000000000000",
      PAYMENT_CALLBACK_HMAC_SECRET: "p".repeat(32),
      REFUND_CARD_SECRET: "r".repeat(32),
      PAYMENT_CALLBACK_BASE_URL: "http://localhost:3000",
    };
    expect(parseEnv(base).CAPTCHA_ENABLED).toBe(false);
    expect(parseEnv(base).ZARINPAL_SANDBOX).toBe(true);
    expect(parseEnv(base).DOCS_ENABLED).toBe(true);
    expect(() => parseEnv({ ...base, CSRF_SIGNING_SECRET: base.SESSION_HMAC_SECRET })).toThrow(/distinct/);
    expect(() => parseEnv({ ...base, REFUND_CARD_SECRET: base.PAYMENT_CALLBACK_HMAC_SECRET })).toThrow(/distinct/);
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: "production",
        SMS_PROVIDER_DRIVER: "mock",
        ZARINPAL_SANDBOX: "true",
        TRUSTED_PROXY_SECRET: "t".repeat(32),
      }),
    ).toThrow(/Mock SMS/);
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: "production",
        SMS_PROVIDER_DRIVER: "http",
        SMS_PROVIDER_BASE_URL: "http://sms",
        SMS_PROVIDER_API_KEY: "k",
        SMS_SENDER_NUMBER: "1000",
        TRUSTED_PROXY_SECRET: "t".repeat(32),
      }),
    ).toThrow(/ZARINPAL_SANDBOX/);
    expect(() =>
      parseEnv({
        ...base,
        NODE_ENV: "production",
        SMS_PROVIDER_DRIVER: "http",
        SMS_PROVIDER_BASE_URL: "http://sms",
        SMS_PROVIDER_API_KEY: "k",
        SMS_SENDER_NUMBER: "1000",
        ZARINPAL_SANDBOX: "false",
      }),
    ).toThrow(/TRUSTED_PROXY_SECRET/);
    expect(
      parseEnv({
        ...base,
        NODE_ENV: "production",
        SMS_PROVIDER_DRIVER: "http",
        SMS_PROVIDER_BASE_URL: "http://sms",
        SMS_PROVIDER_API_KEY: "k",
        SMS_SENDER_NUMBER: "1000",
        ZARINPAL_SANDBOX: "false",
        TRUSTED_PROXY_SECRET: "t".repeat(32),
      }).DOCS_ENABLED,
    ).toBe(false);
  });

  it("allows only the configured application origin", () => {
    expect(originAllowed("http://localhost:3000", "http://localhost:3000", null)).toBe(true);
    expect(originAllowed("http://localhost:3000", "http://evil.example", null)).toBe(false);
    expect(originAllowed("http://localhost:3000", null, "http://localhost:3000/login")).toBe(true);
  });
});

describe("referral invite codes", () => {
  it("normalizes Crockford aliases and keeps repeated characters", () => {
    expect(normalizeReferralCode("a1b2c")).toBe("A1B2C");
    expect(normalizeReferralCode("oil12")).toBe("01112");
    expect(normalizeReferralCode("AAAAA")).toBe("AAAAA");
    expect(normalizeReferralCode("12-34A")).toBe("1234A");
  });

  it("rejects codes outside Crockford Base32 or the wrong length", () => {
    expect(normalizeReferralCode("UUUUU")).toBeNull();
    expect(normalizeReferralCode("ABCD")).toBeNull();
    expect(normalizeReferralCode("ABCDE!")).toBeNull();
  });

  it("draws five Crockford characters, including repeats", () => {
    const code = randomReferralCode();
    expect(code).toHaveLength(5);
    expect([...code].every((char) => CROCKFORD_ALPHABET.includes(char))).toBe(true);
  });
});

describe("session freshness", () => {
  it("grows lockout delay and expires old verification", () => {
    expect(lockoutSeconds(1)).toBe(60);
    expect(lockoutSeconds(2)).toBe(120);
    expect(lockoutSeconds(8)).toBe(900);
    expect(isVerificationFresh(1_000, 1_000 + 14 * 60 * 1000, 900)).toBe(true);
    expect(isVerificationFresh(1_000, 1_000 + 16 * 60 * 1000, 900)).toBe(false);
  });
});

describe("argon2id", () => {
  it("verifies a hash and rejects a different password", async () => {
    const hashed = await hashPassword("a long passphrase", { memoryCost: 19456, timeCost: 2, parallelism: 1 });
    expect(hashed.length).toBeLessThanOrEqual(255);
    expect(hashed.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hashed, "a long passphrase")).toBe(true);
    expect(await verifyPassword(hashed, "another passphrase")).toBe(false);
  });
});
