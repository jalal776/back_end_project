import { createHmac } from "node:crypto";
import { safeEqualText } from "@/infrastructure/crypto/hmac";
import { randomToken } from "@/infrastructure/crypto/random";

const CSRF_TTL_SECONDS = 60 * 60 * 12;

// why: the CSRF token is stateless and signed only with the CSRF secret.
export function issueCsrfToken(secret: string, nowMs: number = Date.now()): string {
  const expiresAt = Math.floor(nowMs / 1000) + CSRF_TTL_SECONDS;
  const payload = `${expiresAt}.${randomToken(16)}`;
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

// why: a token signed with the session secret must not pass as a CSRF token.
export function verifyCsrfToken(secret: string, token: string, nowMs: number = Date.now()): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiresRaw, nonce, signature] = parts;
  if (!expiresRaw || !nonce || !signature || !/^\d+$/.test(expiresRaw)) return false;
  if (Number(expiresRaw) * 1000 < nowMs) return false;
  const payload = `${expiresRaw}.${nonce}`;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  return safeEqualText(signature, expected);
}
