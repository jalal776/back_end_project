import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

// why: credit and reverse must serialize on the attempt row without holding that lock during the gateway HTTP call.
export async function lockAttemptByAuthority(
  tx: Tx,
  input: { authority: string; amount: bigint },
): Promise<number | null> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM gateway_attempts
    WHERE session_token = ${input.authority} AND amount = ${input.amount}
    FOR UPDATE
  `;
  return rows[0]?.id ?? null;
}

// why: a reverse starts from the attempt id after the owner check, then re-reads status under the lock.
export async function lockAttemptById(tx: Tx, attemptId: number): Promise<number | null> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM gateway_attempts WHERE id = ${attemptId} FOR UPDATE
  `;
  return rows[0]?.id ?? null;
}

// why: a NOK callback may only fail a still-pending attempt, compared with the mapped status string.
export async function lockPendingAttemptByAuthority(tx: Tx, authority: string): Promise<number | null> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM gateway_attempts
    WHERE session_token = ${authority} AND status = '10-pending'
    FOR UPDATE
  `;
  return rows[0]?.id ?? null;
}

// why: an empty wallet has no ledger row to lock, so the team row serializes the first credit.
export async function lockTeam(tx: Tx, teamId: number): Promise<void> {
  await tx.$queryRaw<Array<{ id: number }>>`
    SELECT id FROM teams WHERE id = ${teamId} FOR UPDATE
  `;
}

// why: the latest ledger row is the balance; locking it stops two credits from writing the same available total.
export async function lockLatestLedger(
  tx: Tx,
  teamId: number,
): Promise<{ available: bigint; restricted: bigint }> {
  await lockTeam(tx, teamId);
  const rows = await tx.$queryRaw<Array<{ available_balance_after: bigint; restricted_balance_after: bigint }>>`
    SELECT available_balance_after, restricted_balance_after
    FROM transactions
    WHERE team_id = ${teamId}
    ORDER BY created_at DESC, id DESC
    LIMIT 1
    FOR UPDATE
  `;
  const row = rows[0];
  if (!row) return { available: BigInt(0), restricted: BigInt(0) };
  return { available: row.available_balance_after, restricted: row.restricted_balance_after };
}
