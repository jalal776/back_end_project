import type { NextConfig } from "next";
import { unversionedApiRewrites } from "./src/config/api";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  },
];

if (process.env.NODE_ENV === "production") {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  });
}

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/auth/**": ["./data/common-passwords.txt"],
    "/api/v1/auth/**": ["./data/common-passwords.txt"],
    "/swagger/**": ["./node_modules/swagger-ui-dist/swagger-ui.css", "./node_modules/swagger-ui-dist/swagger-ui-bundle.js", "./node_modules/swagger-ui-dist/swagger-ui-standalone-preset.js", "./node_modules/swagger-ui-dist/favicon-32x32.png", "./node_modules/swagger-ui-dist/favicon-16x16.png"],
  },
  // why: browsers and proxies should not keep callback query strings or frame the API.
  headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // why: existing clients and pending Zarinpal callbacks still hit the unversioned URLs.
  rewrites() {
    return unversionedApiRewrites();
  },
};

export default nextConfig;
