import { z } from "zod";
import { NextResponse } from "next/server";
import { getDeps, type AuthDeps } from "@/application/auth/deps";
import { getCurrentSession, type CurrentSession } from "@/application/auth/sessions";
import { AuthError } from "@/domain/errors/auth-error";
import { sessionCookieName } from "@/infrastructure/http/cookies";
import { protectMutation } from "@/infrastructure/http/guards";
import { readCookie, readJson, requestIp, requestUserAgent } from "@/infrastructure/http/request";
import { toErrorResponse } from "@/infrastructure/http/response";

export type MutationContext = {
  deps: AuthDeps;
  ip: string;
  userAgent: string | null;
};

// why: every auth route turns domain errors into the same JSON envelope.
export async function runRoute(request: Request, handler: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await handler();
  } catch (error) {
    return toErrorResponse(request, error);
  }
}

// why: state-changing routes share CSRF, origin, and the trusted client address.
export function beginMutation(request: Request): MutationContext {
  const deps = getDeps();
  protectMutation(request, deps.env, deps.now().getTime());
  return {
    deps,
    ip: requestIp(request, deps.env.TRUSTED_PROXY_IP_HEADER),
    userAgent: requestUserAgent(request),
  };
}

// why: a missing or Redis-expired session is unauthenticated, while a Redis outage still throws.
export async function requireCurrent(request: Request, deps: AuthDeps): Promise<CurrentSession> {
  const token = readCookie(request, sessionCookieName(deps.env.NODE_ENV));
  const current = await getCurrentSession(deps, token);
  if (!current) throw new AuthError("UNAUTHENTICATED");
  return current;
}

// why: invalid bodies become one stable code instead of a Zod issue dump.
export async function readInput<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) throw new AuthError("INVALID_INPUT");
  return parsed.data;
}
