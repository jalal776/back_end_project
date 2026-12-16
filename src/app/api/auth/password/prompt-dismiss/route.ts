import { dismissPasswordPrompt } from "@/application/auth/prompt";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: Maybe Later stores a server-side 30-day snooze and ignores any client duration.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const result = await dismissPasswordPrompt(context.deps, current);
    return jsonOk(result);
  });
}
