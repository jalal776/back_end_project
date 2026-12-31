import { setPassword } from "@/application/auth/password-lifecycle";
import { passwordSetSchema } from "@/application/auth/schemas";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: setting the first password is optional, but it still requires a fresh session.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const body = await readInput(request, passwordSetSchema);
    await setPassword(context.deps, { current, newPassword: body.newPassword });
    return jsonOk({ passwordSet: true });
  });
}
