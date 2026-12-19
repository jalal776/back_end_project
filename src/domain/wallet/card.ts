import { WalletError } from "@/domain/errors/wallet-error";

// why: a refund destination is accepted as 16 digits and never as a formatted PAN.
export function assertCardNumber(value: string): string {
  if (!/^\d{16}$/.test(value)) throw new WalletError("CARD_INVALID");
  return value;
}

// why: list responses may show a card, but only the BIN and the last four digits.
export function maskCardNumber(cardNumber: string): string {
  return `${cardNumber.slice(0, 6)}******${cardNumber.slice(-4)}`;
}
