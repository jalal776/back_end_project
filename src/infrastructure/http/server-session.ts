import { cookies } from "next/headers";
import { getEnv } from "@/config/env";
import { sessionCookieName } from "@/infrastructure/http/cookies";

// why: server components read the HttpOnly session cookie without trusting a client-sent user id.
export async function readServerSessionToken(): Promise<string | null> {
  const env = getEnv();
  const store = await cookies();
  return store.get(sessionCookieName(env.NODE_ENV))?.value ?? null;
}
