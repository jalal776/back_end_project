import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/auth/**": ["./data/common-passwords.txt"],
    "/swagger/**": ["./node_modules/swagger-ui-dist/swagger-ui.css", "./node_modules/swagger-ui-dist/swagger-ui-bundle.js", "./node_modules/swagger-ui-dist/swagger-ui-standalone-preset.js", "./node_modules/swagger-ui-dist/favicon-32x32.png", "./node_modules/swagger-ui-dist/favicon-16x16.png"],
  },
};

export default nextConfig;
