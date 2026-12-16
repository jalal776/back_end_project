import { createHmac, timingSafeEqual } from "node:crypto";

// why: session hashes, OTP digests, and reset tokens must not use a reversible encoding.
export function hmacSha256Hex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

// why: OTP and CSRF checks must not leak the match position through timing.
export function safeEqualText(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}
