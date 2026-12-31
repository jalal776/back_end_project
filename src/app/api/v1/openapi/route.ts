import { authOpenApiDocument } from "@/docs/openapi";
import { docsAreEnabled, docsDisabledResponse } from "@/infrastructure/http/docs-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: Swagger and other clients load the contract without a session.
export function GET() {
  if (!docsAreEnabled()) return docsDisabledResponse();
  return Response.json(authOpenApiDocument());
}
