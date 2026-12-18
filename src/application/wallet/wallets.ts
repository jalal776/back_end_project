import { EMPTY_BALANCE } from "@/domain/wallet/balance";
import { requireMembership, createOwnedWallet } from "@/application/wallet/access";
import type { WalletDeps } from "@/application/wallet/deps";
import { toBalanceView, toTransactionView, toWalletView, type BalanceView, type TransactionView, type WalletView } from "@/application/wallet/serialize";

const DEFAULT_LEDGER_LIMIT = 50;
const MAX_LEDGER_LIMIT = 100;

// why: the signed-in user sees every wallet they currently belong to.
export async function listWallets(deps: WalletDeps, userId: number): Promise<WalletView[]> {
  const members = await deps.prisma.teamMember.findMany({
    where: { userId, isActive: true, status: "active" },
    include: { team: true },
    orderBy: { id: "asc" },
  });
  return members.map(toWalletView);
}

// why: a new wallet is owned only by the caller until invites exist.
export async function createWallet(
  deps: WalletDeps,
  input: { userId: number; displayName: string },
): Promise<WalletView> {
  const teamId = await createOwnedWallet(deps, input);
  const member = await deps.prisma.teamMember.findUniqueOrThrow({
    where: { teamId_userId: { teamId, userId: input.userId } },
    include: { team: true },
  });
  return toWalletView(member);
}

// why: available balance is the latest ledger snapshot, or zero when the wallet has no rows.
export async function getWalletBalance(deps: WalletDeps, input: { userId: number; teamId: number }): Promise<BalanceView> {
  await requireMembership(deps, input);
  const latest = await deps.prisma.transaction.findFirst({
    where: { teamId: input.teamId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const available = latest?.availableBalanceAfter ?? EMPTY_BALANCE.available;
  const restricted = latest?.restrictedBalanceAfter ?? EMPTY_BALANCE.restricted;
  return toBalanceView(input.teamId, available, restricted);
}

// why: the ledger is append-only, so listing newest rows is enough to reconstruct history.
export async function listWalletTransactions(
  deps: WalletDeps,
  input: { userId: number; teamId: number; limit?: number },
): Promise<TransactionView[]> {
  await requireMembership(deps, input);
  const limit = clampLimit(input.limit ?? DEFAULT_LEDGER_LIMIT);
  const rows = await deps.prisma.transaction.findMany({
    where: { teamId: input.teamId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  return rows.map(toTransactionView);
}

// why: a caller cannot ask for an unbounded ledger page.
function clampLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1) return DEFAULT_LEDGER_LIMIT;
  return Math.min(limit, MAX_LEDGER_LIMIT);
}
