import { getWalletBalance } from "@/application/wallet/wallets";
import { getWalletDeps } from "@/application/wallet/deps";
import { parsePositiveInt } from "@/application/wallet/ids";
import { jsonOk } from "@/infrastructure/http/response";
import { requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: balance is read from the ledger snapshot and never from a mutable counter.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return runRoute(request, async () => {
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const { id } = await context.params;
    const balance = await getWalletBalance(deps, { userId: current.user.id, teamId: parsePositiveInt(id) });
    return jsonOk({ balance });
  });
}
