import { settleVerifiedPayment } from "@/application/wallet/callback";
import type { WalletDeps } from "@/application/wallet/deps";

// why: a paid authority with no callback is verified through the same lock-and-credit path.
export async function reconcileUnverifiedPayments(deps: WalletDeps): Promise<{ matched: number; credited: number }> {
  const unpaid = await deps.zarinpal.listUnverified();
  let matched = 0;
  let credited = 0;
  for (const item of unpaid) {
    const attempt = await deps.prisma.gatewayAttempt.findUnique({ where: { sessionToken: item.authority } });
    if (!attempt || attempt.status !== "pending" || attempt.amount !== item.amount) continue;
    matched += 1;
    const outcome = await settleVerifiedPayment(deps, attempt);
    if (outcome.payment === "success") credited += 1;
  }
  return { matched, credited };
}
