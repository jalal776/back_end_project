import { WalletError } from "@/domain/errors/wallet-error";
import { canReverse } from "@/domain/wallet/attempt-status";
import { debitBalance } from "@/domain/wallet/balance";
import { isReverseWindowOpen } from "@/domain/wallet/reverse-window";
import { lockAttemptById, lockLatestLedger } from "@/infrastructure/db/wallet-lock";
import { requireOwner } from "@/application/wallet/access";
import type { WalletDeps } from "@/application/wallet/deps";
import { mergeMetadata } from "@/application/wallet/metadata";

// why: reverse appends a negative ledger row and asks Zarinpal to void the same authority.
export async function reverseGatewayCredit(
  deps: WalletDeps,
  input: { userId: number; transactionId: number },
): Promise<{ reversed: boolean; pending: boolean }> {
  const credit = await deps.prisma.transaction.findUnique({
    where: { id: input.transactionId },
    include: { gatewayAttempt: true },
  });
  if (!credit || credit.type !== "GatewayCredit" || !credit.gatewayAttempt) {
    throw new WalletError("REVERSE_NOT_ALLOWED");
  }
  await requireOwner(deps, { userId: input.userId, teamId: credit.teamId });
  const attempt = credit.gatewayAttempt;
  if (attempt.transactionType !== "gateway_credit" || !attempt.referenceId || !attempt.sessionToken) {
    throw new WalletError("REVERSE_NOT_ALLOWED");
  }
  if (!isReverseWindowOpen(credit.createdAt, deps.now())) throw new WalletError("REVERSE_WINDOW_EXPIRED");
  const authority = attempt.sessionToken;

  return deps.prisma.$transaction(async (tx) => {
    const lockedId = await lockAttemptById(tx, attempt.id);
    if (!lockedId) throw new WalletError("ATTEMPT_NOT_FOUND");
    const locked = await tx.gatewayAttempt.findUniqueOrThrow({ where: { id: lockedId } });
    if (!canReverse(locked.status)) throw new WalletError("REVERSE_NOT_ALLOWED");
    const existingReverse = await tx.transaction.findUnique({
      where: { type_gatewayAttemptId: { type: "Reverse", gatewayAttemptId: locked.id } },
    });
    if (existingReverse) throw new WalletError("ALREADY_REVERSED");
    const previous = await lockLatestLedger(tx, locked.teamId);
    const next = debitBalance(previous, locked.amount);
    await tx.transaction.create({
      data: {
        initiatorId: input.userId,
        teamId: locked.teamId,
        gatewayAttemptId: locked.id,
        type: "Reverse",
        amount: BigInt(0) - locked.amount,
        availableBalanceAfter: next.available,
        restrictedBalanceAfter: next.restricted,
      },
    });
    const reversed = await deps.zarinpal.reversePayment(authority);
    if (reversed.ok) {
      await tx.gatewayAttempt.update({ where: { id: locked.id }, data: { status: "reversed" } });
      return { reversed: true, pending: false };
    }
    if (reversed.kind === "unavailable") {
      await tx.gatewayAttempt.update({
        where: { id: locked.id },
        data: {
          status: "reverse_pending",
          metadata: mergeMetadata(locked.metadata, { reversePending: true }),
        },
      });
      return { reversed: false, pending: true };
    }
    throw new WalletError("GATEWAY_REJECTED");
  });
}
