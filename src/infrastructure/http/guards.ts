import type { Env } from "@/config/env";
import { AuthError } from "@/domain/errors/auth-error";
import { verifyCsrfToken } from "@/infrastructure/crypto/csrf";
import { safeEqualText } from "@/infrastructure/crypto/hmac";
import { originAllowed } from "@/infrastructure/crypto/origin";
import { readCookie } from "@/infrastructure/http/request";
import { csrfCookieName } from "@/infrastructure/http/cookies";

// why: login and authenticated mutations share one CSRF and origin check.
export function protectMutation(request: Request, env: Env, nowMs: number = Date.now()): void {
  if (!originAllowed(env.APP_URL, request.headers.get("origin"), request.headers.get("referer"))) {
    throw new AuthError("CSRF_REJECTED");
  }
  const cookieToken = readCookie(request, csrfCookieName(env.NODE_ENV));
  const headerToken = request.headers.get("x-csrf-token");
  if (!cookieToken || !headerToken || !safeEqualText(cookieToken, headerToken)) {
    throw new AuthError("CSRF_REJECTED");
  }
  if (!verifyCsrfToken(env.CSRF_SIGNING_SECRET, headerToken, nowMs)) {
    throw new AuthError("CSRF_REJECTED");
  }
}
