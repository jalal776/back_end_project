import type { GatewayAttempt, RefundRequest, Team, TeamMember, Transaction } from "@/generated/prisma/client";
import { rialsToJson } from "@/domain/wallet/amount";
import { maskCardNumber } from "@/domain/wallet/card";

export type WalletView = {
  id: number;
  displayName: string | null;
  role: TeamMember["role"];
};

export type BalanceView = {
  teamId: number;
  available: string;
  restricted: string;
};

export type TransactionView = {
  id: number;
  type: Transaction["type"];
  amount: string;
  availableBalanceAfter: string;
  restrictedBalanceAfter: string;
  gatewayAttemptId: number | null;
  createdAt: string;
};

export type RefundView = {
  id: number;
  transactionId: number;
  amount: string;
  status: RefundRequest["status"];
  cardNumber: string;
  createdAt: string;
};

// why: wallet lists expose the membership label, not internal team flags.
export function toWalletView(member: TeamMember & { team: Team }): WalletView {
  return { id: member.teamId, displayName: member.displayName, role: member.role };
}

// why: balances leave the API as rial strings so JSON does not round bigint.
export function toBalanceView(teamId: number, available: bigint, restricted: bigint): BalanceView {
  return { teamId, available: rialsToJson(available), restricted: rialsToJson(restricted) };
}

// why: ledger rows keep the stored type and the balance snapshot after that row.
export function toTransactionView(row: Transaction): TransactionView {
  return {
    id: row.id,
    type: row.type,
    amount: rialsToJson(row.amount),
    availableBalanceAfter: rialsToJson(row.availableBalanceAfter),
    restrictedBalanceAfter: rialsToJson(row.restrictedBalanceAfter),
    gatewayAttemptId: row.gatewayAttemptId,
    createdAt: row.createdAt.toISOString(),
  };
}

// why: refund lists never return the full destination card.
export function toRefundView(row: RefundRequest, cardNumber: string): RefundView {
  return {
    id: row.id,
    transactionId: row.transactionId,
    amount: rialsToJson(row.amount),
    status: row.status,
    cardNumber: maskCardNumber(cardNumber),
    createdAt: row.createdAt.toISOString(),
  };
}

// why: initiate only needs the attempt id and the StartPay URL the browser should open.
export function toInitiateView(attempt: GatewayAttempt, paymentUrl: string): { attemptId: number; paymentUrl: string } {
  return { attemptId: attempt.id, paymentUrl };
}
