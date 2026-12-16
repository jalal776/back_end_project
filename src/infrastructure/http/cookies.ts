import { NextResponse } from "next/server";
import type { Env } from "@/config/env";

// why: the __Host- prefix is only valid on HTTPS, so development keeps a plain name.
export function sessionCookieName(nodeEnv: string): string {
  return nodeEnv === "production" ? "__Host-session" : "session";
}

// why: the CSRF cookie must be readable by the browser and must not be the session cookie.
export function csrfCookieName(nodeEnv: string): string {
  return nodeEnv === "production" ? "__Host-csrf" : "csrf";
}

// why: the session cookie is hidden from document scripts.
export function applySessionCookie(response: NextResponse, env: Env, token: string): void {
  response.cookies.set({
    name: sessionCookieName(env.NODE_ENV),
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.NODE_ENV === "production",
    maxAge: env.SESSION_ABSOLUTE_SECONDS,
  });
}

// why: logout clears the cookie with the same attributes it was set with.
export function clearSessionCookie(response: NextResponse, env: Env): void {
  response.cookies.set({
    name: sessionCookieName(env.NODE_ENV),
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.NODE_ENV === "production",
    maxAge: 0,
  });
}

// why: double-submit CSRF needs a cookie the client can copy into a header.
export function applyCsrfCookie(response: NextResponse, env: Env, token: string): void {
  response.cookies.set({
    name: csrfCookieName(env.NODE_ENV),
    value: token,
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    secure: env.NODE_ENV === "production",
    maxAge: 60 * 60 * 12,
  });
}
