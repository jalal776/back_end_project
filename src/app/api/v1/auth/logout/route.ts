import { logoutCurrent } from "@/application/auth/sessions";
import { clearSessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: ending this browser does not require a fresh step-up.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    await logoutCurrent(context.deps, current);
    const response = jsonOk({ loggedOut: true });
    clearSessionCookie(response, context.deps.env);
    return response;
  });
}
