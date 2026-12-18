import { createHmac, timingSafeEqual } from "node:crypto";

// why: session hashes, OTP digests, and reset tokens must not use a reversible encoding.
export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

// why: the payment callback signature is compared as raw digest bytes, not as hex text.
export function hmacSha256(secret: string, value: string): Buffer {
  return createHmac("sha256", secret).update(value).digest();
}

// why: OTP and CSRF checks must not leak the match position through timing.
export function safeEqualText(left: string, right: string): boolean {
  return safeEqualBytes(Buffer.from(left), Buffer.from(right));
}

// why: HMAC verification must reject a length mismatch before the constant-time compare.
export function safeEqualBytes(left: Buffer, right: Buffer): boolean {
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
