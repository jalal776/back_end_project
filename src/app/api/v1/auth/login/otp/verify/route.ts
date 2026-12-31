import { verifyLoginOtp } from "@/application/auth/login-otp";
import { otpVerifySchema } from "@/application/auth/schemas";
import { applySessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the password prompt decision is calculated and stored before this response is returned.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const body = await readInput(request, otpVerifySchema);
    const result = await verifyLoginOtp(context.deps, {
      phone: body.phone,
      code: body.code,
      ip: context.ip,
      userAgent: context.userAgent,
      referralCode: body.referralCode,
    });
    const response = jsonOk({ user: result.user, passwordPrompt: result.passwordPrompt });
    applySessionCookie(response, context.deps.env, result.token);
    return response;
  });
}
