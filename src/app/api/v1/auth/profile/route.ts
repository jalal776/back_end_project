import { updateFullName } from "@/application/auth/profile";
import { profileSchema } from "@/application/auth/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the display name can be filled in later and is never required at registration.
export async function PATCH(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const body = await readInput(request, profileSchema);
    const user = await updateFullName(context.deps, { current, fullName: body.fullName });
    return jsonOk({ user });
  });
}
