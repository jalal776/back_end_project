import { describe, expect, it } from "vitest";
import { authOpenApiDocument } from "../../src/docs/openapi";

const paths = [
  "/api/v1/openapi",
  "/api/v1/auth/csrf",
  "/api/v1/auth/login/password",
  "/api/v1/auth/login/otp/send",
  "/api/v1/auth/login/otp/verify",
  "/api/v1/auth/me",
  "/api/v1/auth/logout",
  "/api/v1/auth/logout-all",
  "/api/v1/auth/sessions",
  "/api/v1/auth/sessions/{id}",
  "/api/v1/auth/step-up/otp/send",
  "/api/v1/auth/step-up/verify",
  "/api/v1/auth/password/set",
  "/api/v1/auth/password/change",
  "/api/v1/auth/password/forgot",
  "/api/v1/auth/password/reset",
  "/api/v1/auth/password/prompt-dismiss",
  "/api/v1/auth/profile",
  "/api/v1/referrals",
  "/api/v1/wallets",
  "/api/v1/wallets/{id}",
  "/api/v1/wallets/{id}/transactions",
  "/api/v1/wallets/{id}/refunds",
  "/api/v1/payments/zarinpal/initiate",
  "/api/v1/payments/zarinpal/reverse",
  "/api/v1/payment/callback/zarinpal",
];

describe("openapi", () => {
  it("lists every auth and wallet route", () => {
    const document = authOpenApiDocument() as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths).sort()).toEqual([...paths].sort());
  });
});
