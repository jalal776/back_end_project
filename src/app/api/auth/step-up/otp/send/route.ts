import { sendStepUpOtp } from "@/application/auth/step-up";
import { stepUpSendSchema } from "@/application/auth/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the step-up code is sent to the signed-in account, and a client phone is ignored.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const body = await readInput(request, stepUpSendSchema);
    const result = await sendStepUpOtp(context.deps, {
      current,
      ip: context.ip,
      userAgent: context.userAgent,
      captchaToken: body.captchaToken,
    });
    return jsonOk(result);
  });
}
