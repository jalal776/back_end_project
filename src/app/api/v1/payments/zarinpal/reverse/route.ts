import { reverseGatewayCredit } from "@/application/wallet/reverse";
import { getWalletDeps } from "@/application/wallet/deps";
import { reversePaymentSchema } from "@/application/wallet/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: reverse is an authenticated owner action and still requires CSRF.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    beginMutation(request);
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const body = await readInput(request, reversePaymentSchema);
    const result = await reverseGatewayCredit(deps, {
      userId: current.user.id,
      transactionId: body.transactionId,
    });
    return jsonOk(result);
  });
}
