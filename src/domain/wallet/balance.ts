import { WalletError } from "@/domain/errors/wallet-error";

export type LedgerBalance = {
  available: bigint;
  restricted: bigint;
};

export const EMPTY_BALANCE: LedgerBalance = { available: BigInt(0), restricted: BigInt(0) };

// why: a credit only appends; the new available balance is the previous row plus this amount.
export function creditBalance(previous: LedgerBalance, amount: bigint): LedgerBalance {
  return { available: previous.available + amount, restricted: previous.restricted };
}

// why: a reverse must not drive available funds below zero, even if a later spend is added.
export function debitBalance(previous: LedgerBalance, amount: bigint): LedgerBalance {
  if (previous.available < amount) throw new WalletError("INSUFFICIENT_BALANCE");
  return { available: previous.available - amount, restricted: previous.restricted };
}
