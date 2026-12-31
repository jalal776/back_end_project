import { resetPassword } from "@/application/auth/password-lifecycle";
import { resetSchema } from "@/application/auth/schemas";
import { clearSessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: reset exchanges an OTP for a single-use token and never creates a session.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const body = await readInput(request, resetSchema);
    const result =
      body.step === "verify"
        ? await resetPassword(context.deps, {
            step: "verify",
            phone: body.phone,
            code: body.code,
            ip: context.ip,
            userAgent: context.userAgent,
          })
        : await resetPassword(context.deps, {
            step: "confirm",
            resetToken: body.resetToken,
            newPassword: body.newPassword,
            ip: context.ip,
            userAgent: context.userAgent,
          });
    const response = jsonOk(result);
    if ("reset" in result) clearSessionCookie(response, context.deps.env);
    return response;
  });
}
