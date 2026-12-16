import { loginWithPassword } from "@/application/auth/login-password";
import { passwordLoginSchema } from "@/application/auth/schemas";
import { applySessionCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { beginMutation, readInput, runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: password login never creates an account and never asks for a new password.
export async function POST(request: Request) {
  return runRoute(request, async () => {
    const context = beginMutation(request);
    const body = await readInput(request, passwordLoginSchema);
    const result = await loginWithPassword(context.deps, {
      phone: body.phone,
      password: body.password,
      ip: context.ip,
      userAgent: context.userAgent,
    });
    const response = jsonOk({ user: result.user, passwordPrompt: result.passwordPrompt });
    applySessionCookie(response, context.deps.env, result.token);
    return response;
  });
}
