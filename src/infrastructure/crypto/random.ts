import { randomBytes, randomInt } from "node:crypto";

// why: session and reset tokens need cryptographic randomness, not Math.random.
export function randomToken(bytes: number = 32): string {
  return randomBytes(bytes).toString("base64url");
}

// why: the OTP upper bound is exclusive, so this yields 100000 through 999999.
export function randomOtpCode(): string {
  return String(randomInt(100000, 1000000));
}
