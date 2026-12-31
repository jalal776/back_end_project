import { listSessions } from "@/application/auth/sessions";
import { getDeps } from "@/application/auth/deps";
import { jsonOk } from "@/infrastructure/http/response";
import { requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: listing devices is not sensitive enough to require a fresh step-up.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getDeps();
    const current = await requireCurrent(request, deps);
    const sessions = await listSessions(deps, current);
    return jsonOk({ sessions });
  });
}
