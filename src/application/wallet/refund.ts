import { WalletError } from "@/domain/errors/wallet-error";
import { assertCardNumber } from "@/domain/wallet/card";
import { decryptCardNumber, encryptCardNumber } from "@/infrastructure/crypto/card-cipher";
import { isUniqueViolation } from "@/application/auth/accounts";
import { requireOwner } from "@/application/wallet/access";
import type { WalletDeps } from "@/application/wallet/deps";
import { toRefundView, type RefundView } from "@/application/wallet/serialize";

// why: a manual card refund is a request row, not a second gateway credit or a reverse.
export async function createRefundRequest(
  deps: WalletDeps,
  input: { userId: number; teamId: number; transactionId: number; cardNumber: string },
): Promise<RefundView> {
  await requireOwner(deps, { userId: input.userId, teamId: input.teamId });
  const cardNumber = assertCardNumber(input.cardNumber.replace(/\s+/g, ""));
  const credit = await deps.prisma.transaction.findUnique({ where: { id: input.transactionId } });
  if (!credit || credit.teamId !== input.teamId || credit.type !== "GatewayCredit") {
    throw new WalletError("REFUND_NOT_ALLOWED");
  }
  try {
    const created = await deps.prisma.refundRequest.create({
      data: {
        initiatorId: input.userId,
        teamId: input.teamId,
        transactionId: credit.id,
        cardNumber: encryptCardNumber(deps.env.REFUND_CARD_SECRET, cardNumber),
        amount: credit.amount,
        status: "pending",
      },
    });
    return toRefundView(created, cardNumber);
  } catch (error) {
    if (isUniqueViolation(error)) throw new WalletError("ALREADY_REFUNDED");
    throw error;
  }
}

// why: owners list refund requests with a masked card, never the stored ciphertext.
export async function listRefundRequests(
  deps: WalletDeps,
  input: { userId: number; teamId: number },
): Promise<RefundView[]> {
  await requireOwner(deps, input);
  const rows = await deps.prisma.refundRequest.findMany({
    where: { teamId: input.teamId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((row) => toRefundView(row, decryptCardNumber(deps.env.REFUND_CARD_SECRET, row.cardNumber)));
}
