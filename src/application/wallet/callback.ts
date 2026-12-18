import type { GatewayAttempt } from "@/generated/prisma/client";
import { WalletError } from "@/domain/errors/wallet-error";
import { authorityMatchesSandbox } from "@/domain/wallet/authority";
import { canCredit, canMarkFailed } from "@/domain/wallet/attempt-status";
import { creditBalance } from "@/domain/wallet/balance";
import { verifyCallbackSignature } from "@/infrastructure/crypto/callback-hmac";
import { lockAttemptByAuthority, lockLatestLedger, lockPendingAttemptByAuthority } from "@/infrastructure/db/wallet-lock";
import { isUniqueViolation } from "@/application/auth/accounts";
import type { WalletDeps } from "@/application/wallet/deps";
import { mergeMetadata } from "@/application/wallet/metadata";
import { assertCallbackAllowed } from "@/application/wallet/rate-limit";

export type CallbackInput = {
  authority: string | null;
  status: string | null;
  signature: string | null;
  ip: string;
};

export type CallbackOutcome = {
  payment: "success" | "failed";
  code: string;
};

// why: Zarinpal returns the browser here; credit happens only after HMAC, Status OK, and verify.
export async function handlePaymentCallback(deps: WalletDeps, input: CallbackInput): Promise<CallbackOutcome> {
  await assertCallbackAllowed(deps, input.ip);
  if (!input.authority) return failOutcome("ATTEMPT_NOT_FOUND");
  const attempt = await deps.prisma.gatewayAttempt.findUnique({ where: { sessionToken: input.authority } });
  if (!attempt || !attempt.salt) return failOutcome("ATTEMPT_NOT_FOUND");
  const signed = verifyCallbackSignature(
    deps.env.PAYMENT_CALLBACK_HMAC_SECRET,
    { attemptId: attempt.id, amount: attempt.amount, salt: attempt.salt },
    input.signature,
  );
  if (!signed) return failOutcome("INVALID_CALLBACK_SIGNATURE");
  if (input.status !== "OK") {
    await markPendingFailed(deps, input.authority, { gatewayStatus: input.status ?? "missing" });
    return failOutcome("PAYMENT_NOT_VERIFIED");
  }
  if (!authorityMatchesSandbox(input.authority, deps.env.ZARINPAL_SANDBOX)) {
    await markPendingFailed(deps, input.authority, { authorityRejected: true });
    return failOutcome("PAYMENT_NOT_VERIFIED");
  }
  return settleVerifiedPayment(deps, attempt);
}

// why: a missed callback reuses the same verify-and-credit path after matching amount and authority.
export async function settleVerifiedPayment(deps: WalletDeps, attempt: GatewayAttempt): Promise<CallbackOutcome> {
  if (!attempt.sessionToken) return failOutcome("ATTEMPT_NOT_FOUND");
  const verified = await deps.zarinpal.verifyPayment({ authority: attempt.sessionToken, amount: attempt.amount });
  if (!verified.ok && verified.kind === "unavailable") return failOutcome("GATEWAY_UNAVAILABLE");
  if (verified.amount !== null && verified.amount !== attempt.amount) {
    await markPendingFailed(deps, attempt.sessionToken, { gatewayCode: verified.code });
    return failOutcome("AMOUNT_MISMATCH");
  }
  if (!verified.ok && verified.code === -50) {
    await markPendingFailed(deps, attempt.sessionToken, { gatewayCode: -50 });
    return failOutcome("AMOUNT_MISMATCH");
  }
  if (!verified.ok) {
    await markPendingFailed(deps, attempt.sessionToken, { gatewayCode: verified.code });
    return failOutcome("PAYMENT_NOT_VERIFIED");
  }
  try {
    await creditVerifiedAttempt(deps, { attempt, verified });
    return { payment: "success", code: "OK" };
  } catch (error) {
    if (error instanceof WalletError) return failOutcome(error.code);
    throw error;
  }
}

// why: the ledger insert and status change share one lock so a second callback cannot credit twice.
async function creditVerifiedAttempt(
  deps: WalletDeps,
  input: {
    attempt: GatewayAttempt;
    verified: Extract<Awaited<ReturnType<WalletDeps["zarinpal"]["verifyPayment"]>>, { ok: true }>;
  },
): Promise<void> {
  const authority = input.attempt.sessionToken;
  if (!authority) throw new WalletError("ATTEMPT_NOT_FOUND");
  await deps.prisma.$transaction(async (tx) => {
    const lockedId = await lockAttemptByAuthority(tx, { authority, amount: input.attempt.amount });
    if (!lockedId) throw new WalletError("ATTEMPT_NOT_FOUND");
    const locked = await tx.gatewayAttempt.findUniqueOrThrow({ where: { id: lockedId } });
    const existing = await tx.transaction.findUnique({
      where: { type_gatewayAttemptId: { type: "GatewayCredit", gatewayAttemptId: locked.id } },
    });
    if (existing) {
      if (locked.status !== "successful") {
        await tx.gatewayAttempt.update({ where: { id: locked.id }, data: { status: "successful" } });
      }
      return;
    }
    if (!canCredit(locked.status)) throw new WalletError("PAYMENT_NOT_VERIFIED");
    await tx.gatewayAttempt.update({
      where: { id: locked.id },
      data: {
        status: "successful",
        referenceId: input.verified.refId,
        maskedPan: input.verified.maskedPan,
        hashedPan: input.verified.hashedPan,
        fee: input.verified.fee ?? locked.fee,
        metadata: mergeMetadata(locked.metadata, { verifyCode: input.verified.code }),
      },
    });
    const previous = await lockLatestLedger(tx, locked.teamId);
    const next = creditBalance(previous, locked.amount);
    try {
      await tx.transaction.create({
        data: {
          initiatorId: locked.initiatorId,
          teamId: locked.teamId,
          gatewayAttemptId: locked.id,
          type: "GatewayCredit",
          amount: locked.amount,
          availableBalanceAfter: next.available,
          restrictedBalanceAfter: next.restricted,
        },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  });
}

// why: NOK and verify failures close only a pending attempt and never write a ledger row.
async function markPendingFailed(
  deps: WalletDeps,
  authority: string,
  extra: Record<string, unknown>,
): Promise<void> {
  await deps.prisma.$transaction(async (tx) => {
    const lockedId = await lockPendingAttemptByAuthority(tx, authority);
    if (!lockedId) return;
    const locked = await tx.gatewayAttempt.findUniqueOrThrow({ where: { id: lockedId } });
    if (!canMarkFailed(locked.status)) return;
    await tx.gatewayAttempt.update({
      where: { id: locked.id },
      data: { status: "failed", metadata: mergeMetadata(locked.metadata, extra) },
    });
  });
}

// why: the browser redirect carries a stable code and never a stack or PAN.
function failOutcome(code: string): CallbackOutcome {
  return { payment: "failed", code };
}
