import { changePassword } from "@/application/auth/password-lifecycle";
import { passwordChangeSchema } from "@/application/auth/schemas";
import { applySessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, requireCurrent, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the current password refreshes the session, then every other device is signed out.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const current = await requireCurrent(request, context.deps);
    const body = await readInput(request, passwordChangeSchema);
    const result = await changePassword(context.deps, {
      current,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      ip: context.ip,
      userAgent: context.userAgent,
    });
    const response = jsonOk({ passwordChanged: true });
    applySessionCookie(response, context.deps.env, result.token);
    return response;
  });
}
