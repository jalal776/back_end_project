import { revokeSessionById } from "@/application/auth/sessions";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: revoking another device requires a fresh session, and this device must use logout.
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return runRoute(request, async () => {
    const mutation = beginMutation(request);
    const current = await requireCurrent(request, mutation.deps);
    const { id } = await context.params;
    await revokeSessionById(mutation.deps, { current, sessionId: id });
    return jsonOk({ revoked: true });
  });
}
