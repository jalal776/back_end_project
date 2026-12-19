import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "v1.";
const IV_BYTES = 12;
const TAG_BYTES = 16;

// why: refund PANs must be unreadable in the database, and the key stays separate from HMAC secrets.
export function encryptCardNumber(secret: string, cardNumber: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", cardKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(cardNumber, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

// why: list responses still need the digits to mask, including rows stored before encryption.
export function decryptCardNumber(secret: string, stored: string): string {
  if (/^\d{16}$/.test(stored)) return stored;
  if (!stored.startsWith(PREFIX)) throw new Error("Refund card ciphertext is invalid");
  const packed = Buffer.from(stored.slice(PREFIX.length), "base64url");
  if (packed.length <= IV_BYTES + TAG_BYTES) throw new Error("Refund card ciphertext is invalid");
  const iv = packed.subarray(0, IV_BYTES);
  const tag = packed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const encrypted = packed.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", cardKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

// why: AES-256 needs a 32-byte key derived from the configured secret.
function cardKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}
