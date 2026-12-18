import { initiatePayment } from "@/application/wallet/initiate";
import { getWalletDeps } from "@/application/wallet/deps";
import { initiatePaymentSchema } from "@/application/wallet/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the browser receives a StartPay URL; the merchant id never leaves the server.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    beginMutation(request);
    const deps = getWalletDeps();
    const current = await requireCurrent(request, deps);
    const body = await readInput(request, initiatePaymentSchema);
    const payment = await initiatePayment(deps, {
      userId: current.user.id,
      phone: current.user.phone,
      amount: body.amount,
      description: body.description,
      teamId: body.teamId,
    });
    return jsonOk(payment);
  });
}
