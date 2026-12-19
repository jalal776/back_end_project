import type { Env } from "@/config/env";
import { AuthError } from "@/domain/errors/auth-error";
import { safeEqualText } from "@/infrastructure/crypto/hmac";

const PROXY_AUTH_HEADER = "x-proxy-auth";
const MAX_JSON_BYTES = 16_384;

// why: the client IP header is trusted only from the reverse proxy that knows the shared secret.
export function requestIp(request: Request, env: Env): string {
  if (!proxyAddressTrusted(request, env)) return "unknown";
  const raw = request.headers.get(env.TRUSTED_PROXY_IP_HEADER);
  const first = raw?.split(",")[0]?.trim() ?? "";
  if (!first) return "unknown";
  return first.slice(0, 45);
}

// why: a spoofed IP header must not move the caller onto another rate-limit bucket.
function proxyAddressTrusted(request: Request, env: Env): boolean {
  if (env.TRUSTED_PROXY_SECRET) {
    return safeEqualText(request.headers.get(PROXY_AUTH_HEADER) ?? "", env.TRUSTED_PROXY_SECRET);
  }
  return env.NODE_ENV !== "production";
}

// why: device labels are stored, and a huge user agent must not blow the column.
export function requestUserAgent(request: Request): string | null {
  const value = request.headers.get("user-agent");
  if (!value) return null;
  return value.slice(0, 255);
}

// why: route handlers and tests both need the cookie without Next's request subclass.
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// why: invalid or oversized JSON is a client error, not an unhandled exception.
export async function readJson(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > MAX_JSON_BYTES) throw new AuthError("INVALID_INPUT");
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_JSON_BYTES) throw new AuthError("INVALID_INPUT");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AuthError("INVALID_INPUT");
  }
}
