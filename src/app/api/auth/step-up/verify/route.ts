import { verifyStepUp } from "@/application/auth/step-up";
import { stepUpSchema } from "@/application/auth/schemas";
import { applySessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: a successful step-up rotates the session cookie and refreshes lastVerifiedAt.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const body = await readInput(request, stepUpSchema);
    const result = await verifyStepUp(context.deps, {
      current,
      method: body.method,
      code: body.method === "otp" ? body.code : undefined,
      password: body.method === "password" ? body.password : undefined,
      ip: context.ip,
      userAgent: context.userAgent,
    });
    const response = jsonOk({ verified: true });
    applySessionCookie(response, context.deps.env, result.token);
    return response;
  });
}
