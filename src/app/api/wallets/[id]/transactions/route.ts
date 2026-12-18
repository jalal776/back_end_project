import { listWalletTransactions } from "@/application/wallet/wallets";
import { getWalletDeps } from "@/application/wallet/deps";
import { parsePositiveInt } from "@/application/wallet/ids";
import { jsonOk } from "@/infrastructure/http/response";
import { requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the ledger history is visible only to an active member of that wallet.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return runRoute(request, async () => {
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const { id } = await context.params;
    const limitRaw = new URL(request.url).searchParams.get("limit");
    const transactions = await listWalletTransactions(deps, {
      userId: current.user.id,
      teamId: parsePositiveInt(id),
      limit: limitRaw ? parsePositiveInt(limitRaw) : undefined,
    });
    return jsonOk({ transactions });
  });
}
