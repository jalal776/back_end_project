import { WalletError } from "@/domain/errors/wallet-error";

const MAX_DESCRIPTION = 500;

// why: Zarinpal rejects a missing or oversized description with -9, so we fail before the gateway call.
export function assertDescription(value: string): string {
  const description = value.trim();
  if (description.length < 1 || description.length > MAX_DESCRIPTION) {
    throw new WalletError("DESCRIPTION_INVALID");
  }
  return description;
}
