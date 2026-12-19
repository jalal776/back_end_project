import { describe, expect, it } from "vitest";
import { WalletError } from "@/domain/errors/wallet-error";
import { parseChargeAmount } from "@/domain/wallet/amount";
import { authorityMatchesSandbox } from "@/domain/wallet/authority";
import { creditBalance, debitBalance, EMPTY_BALANCE } from "@/domain/wallet/balance";
import { assertCardNumber, maskCardNumber } from "@/domain/wallet/card";
import { assertDescription } from "@/domain/wallet/description";
import { isReverseWindowOpen } from "@/domain/wallet/reverse-window";
import { canCredit, canMarkFailed, canReverse } from "@/domain/wallet/attempt-status";
import { signCallback, verifyCallbackSignature } from "@/infrastructure/crypto/callback-hmac";
import { decryptCardNumber, encryptCardNumber } from "@/infrastructure/crypto/card-cipher";

const secret = "p".repeat(32);

describe("charge amount and description", () => {
  it("accepts integer rials at the documented floor and rejects smaller values", () => {
    expect(parseChargeAmount(1000)).toBe(BigInt(1000));
    expect(parseChargeAmount("2500")).toBe(BigInt(2500));
    expect(() => parseChargeAmount(999)).toThrow(WalletError);
    expect(() => parseChargeAmount(10.5)).toThrow(WalletError);
  });

  it("rejects an empty or oversized description", () => {
    expect(assertDescription(" شارژ کیف ")).toBe("شارژ کیف");
    expect(() => assertDescription("")).toThrow(WalletError);
    expect(() => assertDescription("x".repeat(501))).toThrow(WalletError);
  });
});

describe("authority, card, and reverse window", () => {
  it("keeps sandbox and production authorities apart", () => {
    expect(authorityMatchesSandbox("S123", true)).toBe(true);
    expect(authorityMatchesSandbox("A123", true)).toBe(false);
    expect(authorityMatchesSandbox("A123", false)).toBe(true);
    expect(authorityMatchesSandbox("S123", false)).toBe(false);
  });

  it("masks a stored card and rejects a short number", () => {
    expect(assertCardNumber("5022291234565995")).toBe("5022291234565995");
    expect(maskCardNumber("5022291234565995")).toBe("502229******5995");
    expect(() => assertCardNumber("502229123456")).toThrow(WalletError);
  });

  it("encrypts a refund card and still reads a legacy 16-digit row", () => {
    const secret = "r".repeat(32);
    const stored = encryptCardNumber(secret, "5022291234565995");
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored.includes("5022291234565995")).toBe(false);
    expect(decryptCardNumber(secret, stored)).toBe("5022291234565995");
    expect(decryptCardNumber(secret, "5022291234565995")).toBe("5022291234565995");
    expect(() => decryptCardNumber("x".repeat(32), stored)).toThrow();
  });

  it("closes reverse after 30 minutes", () => {
    const creditedAt = new Date("2026-12-18T10:00:00.000Z");
    expect(isReverseWindowOpen(creditedAt, new Date("2026-12-18T10:29:59.000Z"))).toBe(true);
    expect(isReverseWindowOpen(creditedAt, new Date("2026-12-18T10:30:00.000Z"))).toBe(false);
  });
});

describe("ledger math and attempt status", () => {
  it("credits and refuses a reverse that would go negative", () => {
    const credited = creditBalance(EMPTY_BALANCE, BigInt(5000));
    expect(credited.available).toBe(BigInt(5000));
    expect(debitBalance(credited, BigInt(2000)).available).toBe(BigInt(3000));
    expect(() => debitBalance(credited, BigInt(6000))).toThrow(WalletError);
  });

  it("allows credit after a crash and forbids failing a successful attempt", () => {
    expect(canCredit("pending")).toBe(true);
    expect(canCredit("successful")).toBe(true);
    expect(canMarkFailed("pending")).toBe(true);
    expect(canMarkFailed("successful")).toBe(false);
    expect(canReverse("successful")).toBe(true);
    expect(canReverse("reversed")).toBe(false);
  });
});

describe("callback hmac", () => {
  it("accepts the signature for the stored attempt and rejects a tampered amount", () => {
    const input = { attemptId: 9, amount: BigInt(1000), salt: "c2FsdA==" };
    const signature = signCallback(secret, input);
    expect(verifyCallbackSignature(secret, input, signature)).toBe(true);
    expect(verifyCallbackSignature(secret, { ...input, amount: BigInt(2000) }, signature)).toBe(false);
    expect(verifyCallbackSignature(secret, input, null)).toBe(false);
  });
});
