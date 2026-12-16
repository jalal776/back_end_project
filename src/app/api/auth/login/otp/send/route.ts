import { sendLoginOtp } from "@/application/auth/login-otp";
import { otpSendSchema } from "@/application/auth/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: a successful response means the provider accepted the code, not merely that the number exists.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const body = await readInput(request, otpSendSchema);
    const result = await sendLoginOtp(context.deps, {
      phone: body.phone,
      ip: context.ip,
      userAgent: context.userAgent,
      captchaToken: body.captchaToken,
    });
    return jsonOk(result);
  });
}
