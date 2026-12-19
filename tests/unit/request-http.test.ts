import { describe, expect, it } from "vitest";
import { AuthError } from "@/domain/errors/auth-error";
import { parseEnv } from "@/config/env";
import { readJson, requestIp } from "@/infrastructure/http/request";

const base = {
  DATABASE_URL: "postgresql://auth:auth@127.0.0.1:5432/auth",
  REDIS_URL: "redis://127.0.0.1:6379",
  APP_URL: "http://localhost:3000",
  SESSION_HMAC_SECRET: "s".repeat(32),
  CSRF_SIGNING_SECRET: "c".repeat(32),
  OTP_HMAC_SECRET: "o".repeat(32),
  ZARINPAL_MERCHANT_ID: "00000000-0000-4000-8000-000000000000",
  PAYMENT_CALLBACK_HMAC_SECRET: "p".repeat(32),
  REFUND_CARD_SECRET: "r".repeat(32),
  PAYMENT_CALLBACK_BASE_URL: "http://localhost:3000",
};

describe("request IP and JSON body", () => {
  it("ignores a spoofed IP header when the proxy secret does not match", () => {
    const env = parseEnv({ ...base, NODE_ENV: "test", TRUSTED_PROXY_SECRET: "t".repeat(32) });
    const spoofed = new Request("http://localhost:3000/api/auth/csrf", {
      headers: { "x-real-ip": "203.0.113.9" },
    });
    expect(requestIp(spoofed, env)).toBe("unknown");
    const trusted = new Request("http://localhost:3000/api/auth/csrf", {
      headers: { "x-real-ip": "203.0.113.9", "x-proxy-auth": "t".repeat(32) },
    });
    expect(requestIp(trusted, env)).toBe("203.0.113.9");
  });

  it("rejects a JSON body larger than 16 KiB", async () => {
    const request = new Request("http://localhost:3000/api/auth/login/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pad: "x".repeat(20_000) }),
    });
    await expect(readJson(request)).rejects.toBeInstanceOf(AuthError);
  });
});
