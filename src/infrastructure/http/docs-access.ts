import { getEnv } from "@/config/env";

// why: production must not publish Swagger unless the operator turns docs on.
export function docsAreEnabled(): boolean {
  return getEnv().DOCS_ENABLED;
}

// why: disabled docs look like a missing route, not an auth challenge.
export function docsDisabledResponse(): Response {
  return new Response("Not found", { status: 404 });
}
