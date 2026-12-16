import { toPublicUser } from "@/application/auth/public-user";
import { getDeps } from "@/application/auth/deps";
import { jsonOk } from "@/infrastructure/http/response";
import { requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the browser learns who is signed in without receiving a prompt decision it could replay.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getDeps();
    const current = await requireCurrent(request, deps);
    return jsonOk({ user: toPublicUser(current.user) });
  });
}
