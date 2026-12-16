import { assertFresh, revokeEverySession } from "@/application/auth/sessions";
import { clearSessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: ending every device is sensitive, so the session must have been verified recently.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    assertFresh(context.deps, current);
    await revokeEverySession(context.deps, { userId: current.user.id, reason: "LOGOUT_ALL" });
    const response = jsonOk({ loggedOut: true });
    clearSessionCookie(response, context.deps.env);
    return response;
  });
}
