import { requestPasswordReset } from "@/application/auth/password-lifecycle";
import { otpSendSchema } from "@/application/auth/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the response stays generic and does not claim a message was sent.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const body = await readInput(request, otpSendSchema);
    const result = await requestPasswordReset(context.deps, {
      phone: body.phone,
      ip: context.ip,
      userAgent: context.userAgent,
      captchaToken: body.captchaToken,
    });
    return jsonOk(result);
  });
}
