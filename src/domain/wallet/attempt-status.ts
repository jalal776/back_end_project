export type AttemptStatus = "pending" | "successful" | "reverse_pending" | "failed" | "reversed";

// why: a failed callback may only close a still-pending attempt, never a credited one.
export function canMarkFailed(status: AttemptStatus): boolean {
  return status === "pending";
}

// why: credit is allowed after verify, including a crash that verified before the ledger insert.
export function canCredit(status: AttemptStatus): boolean {
  return status === "pending" || status === "successful";
}

// why: only a successful gateway credit can enter the reverse path.
export function canReverse(status: AttemptStatus): boolean {
  return status === "successful";
}
