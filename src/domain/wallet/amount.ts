import { WalletError } from "@/domain/errors/wallet-error";

export const MIN_CHARGE_RIALS = BigInt(1000);
export const MAX_CHARGE_RIALS = BigInt(1_000_000_000);

// why: Zarinpal charges integer rials, and a float or toman amount would verify against the wrong row.
export function parseChargeAmount(value: unknown): bigint {
  if (typeof value === "bigint") return assertChargeAmount(value);
  if (typeof value === "number" && Number.isInteger(value)) return assertChargeAmount(BigInt(value));
  if (typeof value === "string" && /^-?\d+$/.test(value)) return assertChargeAmount(BigInt(value));
  throw new WalletError("AMOUNT_INVALID");
}

// why: the documented floor is 1000 rials and -41 caps a payment at 100 million tomans.
export function assertChargeAmount(amount: bigint): bigint {
  if (amount < MIN_CHARGE_RIALS || amount > MAX_CHARGE_RIALS) throw new WalletError("AMOUNT_INVALID");
  return amount;
}

// why: JSON cannot carry bigint, so every money field leaves the API as a decimal string.
export function rialsToJson(amount: bigint): string {
  return amount.toString();
}
