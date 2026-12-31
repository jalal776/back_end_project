import { getDeps } from "@/application/auth/deps";
import { readReferralSummary } from "@/application/referral/codes";
import { jsonOk } from "@/infrastructure/http/response";
import { requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the signed-in user needs their invite token and how many accounts used it.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getDeps();
    const current = await requireCurrent(request, deps);
    const referral = await readReferralSummary(deps, current.user);
    return jsonOk({ referral });
  });
}
