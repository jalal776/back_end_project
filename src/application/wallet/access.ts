import type { Prisma, TeamMember } from "@/generated/prisma/client";
import { WalletError } from "@/domain/errors/wallet-error";
import type { WalletDeps } from "@/application/wallet/deps";

type Tx = Prisma.TransactionClient;

const PERSONAL_WALLET_NAME = "Personal wallet";

// why: charging or reading a wallet requires an active membership on that team.
export async function requireMembership(deps: WalletDeps, input: { userId: number; teamId: number }): Promise<TeamMember> {
  const member = await deps.prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: input.teamId, userId: input.userId } },
  });
  if (!member || !member.isActive || member.status !== "active") throw new WalletError("WALLET_NOT_FOUND");
  return member;
}

// why: charging, reversing, or refunding a wallet the caller does not own is forbidden, not a missing resource.
export async function requireOwner(deps: WalletDeps, input: { userId: number; teamId: number }): Promise<TeamMember> {
  const member = await deps.prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: input.teamId, userId: input.userId } },
  });
  if (!member || !member.isActive || member.status !== "active" || member.role !== "owner") {
    throw new WalletError("TEAM_FORBIDDEN");
  }
  return member;
}

// why: a charge without teamId uses the personal wallet, creating it when the user has none.
export async function resolveChargeWallet(
  deps: WalletDeps,
  input: { userId: number; teamId?: number },
): Promise<number> {
  if (input.teamId !== undefined) {
    await requireOwner(deps, { userId: input.userId, teamId: input.teamId });
    return input.teamId;
  }
  const existing = await deps.prisma.teamMember.findFirst({
    where: { userId: input.userId, isActive: true, status: "active", role: "owner" },
    orderBy: { id: "asc" },
  });
  if (existing) return existing.teamId;
  return createOwnedWallet(deps, { userId: input.userId, displayName: PERSONAL_WALLET_NAME });
}

// why: creating a wallet always inserts the team and the owner membership together.
export async function createOwnedWallet(
  deps: WalletDeps,
  input: { userId: number; displayName: string },
): Promise<number> {
  return deps.prisma.$transaction((tx) => insertOwnedWallet(tx, input));
}

// why: the personal-wallet path and the explicit create path share one insert.
export async function insertOwnedWallet(
  tx: Tx,
  input: { userId: number; displayName: string },
): Promise<number> {
  const team = await tx.team.create({ data: { isActive: true } });
  await tx.teamMember.create({
    data: {
      teamId: team.id,
      userId: input.userId,
      displayName: input.displayName,
      role: "owner",
      isActive: true,
      status: "active",
    },
  });
  return team.id;
}
