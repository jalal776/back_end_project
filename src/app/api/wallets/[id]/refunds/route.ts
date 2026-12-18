import { createRefundRequest, listRefundRequests } from "@/application/wallet/refund";
import { getWalletDeps } from "@/application/wallet/deps";
import { parsePositiveInt } from "@/application/wallet/ids";
import { createRefundSchema } from "@/application/wallet/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: refund lists mask the destination card and stay limited to the wallet owner.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return runRoute(request, async () => {
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const { id } = await context.params;
    const refunds = await listRefundRequests(deps, { userId: current.user.id, teamId: parsePositiveInt(id) });
    return jsonOk({ refunds });
  });
}

// why: a manual refund request stores the card once and never logs it.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return runRoute(request, async () => {
    beginMutation(request);
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const { id } = await context.params;
    const body = await readInput(request, createRefundSchema);
    const refund = await createRefundRequest(deps, {
      userId: current.user.id,
      teamId: parsePositiveInt(id),
      transactionId: body.transactionId,
      cardNumber: body.cardNumber,
    });
    return jsonOk({ refund }, 201);
  });
}
