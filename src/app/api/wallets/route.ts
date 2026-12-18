import { createWallet, listWallets } from "@/application/wallet/wallets";
import { getWalletDeps } from "@/application/wallet/deps";
import { createWalletSchema } from "@/application/wallet/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the signed-in user lists only wallets they currently belong to.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const wallets = await listWallets(deps, current.user.id);
    return jsonOk({ wallets });
  });
}

// why: creating a wallet is a state change and needs the same CSRF check as other mutations.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    beginMutation(request);
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const body = await readInput(request, createWalletSchema);
    const wallet = await createWallet(deps, { userId: current.user.id, displayName: body.displayName });
    return jsonOk({ wallet }, 201);
  });
}
