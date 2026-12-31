import { randomBytes, randomInt } from "node:crypto";
import { CROCKFORD_ALPHABET, REFERRAL_CODE_LENGTH } from "@/domain/referral/invite-code";

// why: session and reset tokens need cryptographic randomness, not Math.random.
export function randomToken(bytes: number = 32): string {
  return randomBytes(bytes).toString("base64url");
}

// why: the OTP upper bound is exclusive, so this yields 100000 through 999999.
export function randomOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

// why: invite tokens must be unguessable and drawn only from the Crockford alphabet.
export function randomReferralCode(): string {
  let code = "";
  for (let index = 0; index < REFERRAL_CODE_LENGTH; index += 1) {
    code += CROCKFORD_ALPHABET[randomInt(CROCKFORD_ALPHABET.length)];
  }
  return code;
}
