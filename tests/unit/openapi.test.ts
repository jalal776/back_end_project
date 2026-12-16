import { describe, expect, it } from "vitest";
import { authOpenApiDocument } from "../../src/docs/openapi";

const paths = [
  "/api/openapi",
  "/api/auth/csrf",
  "/api/auth/login/password",
  "/api/auth/login/otp/send",
  "/api/auth/login/otp/verify",
  "/api/auth/me",
  "/api/auth/logout",
  "/api/auth/logout-all",
  "/api/auth/sessions",
  "/api/auth/sessions/{id}",
  "/api/auth/step-up/otp/send",
  "/api/auth/step-up/verify",
  "/api/auth/password/set",
  "/api/auth/password/change",
  "/api/auth/password/forgot",
  "/api/auth/password/reset",
  "/api/auth/password/prompt-dismiss",
  "/api/auth/profile",
];

describe("openapi", () => {
  it("lists every auth route", () => {
    const document = authOpenApiDocument() as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths).sort()).toEqual([...paths].sort());
  });
});
