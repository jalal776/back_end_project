import { describe, expect, it } from "vitest";
import { API_PREFIX, apiPath, unversionedApiRewrites } from "../../src/config/api";

describe("api version", () => {
  it("prefixes handler paths with /api/v1", () => {
    expect(API_PREFIX).toBe("/api/v1");
    expect(apiPath("/auth/csrf")).toBe("/api/v1/auth/csrf");
    expect(apiPath("payment/callback/zarinpal")).toBe("/api/v1/payment/callback/zarinpal");
  });

  it("rewrites each unversioned root onto the v1 handler", () => {
    const rewrites = unversionedApiRewrites();
    expect(rewrites).toContainEqual({ source: "/api/auth", destination: "/api/v1/auth" });
    expect(rewrites).toContainEqual({
      source: "/api/auth/:path*",
      destination: "/api/v1/auth/:path*",
    });
    expect(rewrites).toContainEqual({
      source: "/api/payment/:path*",
      destination: "/api/v1/payment/:path*",
    });
    expect(rewrites.some((rule) => rule.source.startsWith("/api/v1"))).toBe(false);
  });
});
