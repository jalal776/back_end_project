import { randomBytes } from "node:crypto";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// why: the callback HMAC needs a per-attempt salt that is never reused across payments.
export function randomSalt(): string {
  return randomBytes(32).toString("base64");
}

// why: the merchant correlation key is 64 Crockford characters from a CSPRNG, not a guessable id.
export function randomCorrelationKey(): string {
  const bytes = randomBytes(64);
  let key = "";
  for (const byte of bytes) key += CROCKFORD[byte % 32];
  return key;
}
