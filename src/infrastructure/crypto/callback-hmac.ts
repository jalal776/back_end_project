import { hmacSha256, safeEqualBytes } from "@/infrastructure/crypto/hmac";

export type CallbackMacInput = {
  attemptId: number;
  amount: bigint;
  salt: string;
};

// why: the callback URL is bound to the stored attempt, amount, and salt, not to query values from Zarinpal.
export function signCallback(secret: string, input: CallbackMacInput): string {
  return hmacSha256(secret, callbackMacData(input)).toString("base64");
}

// why: a missing or truncated sig must fail closed before verify or credit.
export function verifyCallbackSignature(secret: string, input: CallbackMacInput, signature: string | null): boolean {
  if (!signature) return false;
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  if (provided.length === 0) return false;
  return safeEqualBytes(hmacSha256(secret, callbackMacData(input)), provided);
}

// why: the MAC input stays a single canonical string so amount formatting cannot drift.
export function callbackMacData(input: CallbackMacInput): string {
  return `${input.attemptId}:${input.amount.toString()}:${input.salt}`;
}
