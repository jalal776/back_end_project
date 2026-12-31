import { issueCsrfToken } from "@/infrastructure/crypto/csrf";
import { applyCsrfCookie } from "@/infrastructure/http/cookies";
import { jsonOk } from "@/infrastructure/http/response";
import { getDeps } from "@/application/auth/deps";
import { runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: the browser needs a readable CSRF cookie before the first login POST.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getDeps();
    const token = issueCsrfToken(deps.env.CSRF_SIGNING_SECRET, deps.now().getTime());
    const response = jsonOk({ token });
    applyCsrfCookie(response, deps.env, token);
    return response;
  });
}
