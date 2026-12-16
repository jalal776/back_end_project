import { authOpenApiDocument } from "@/docs/openapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: Swagger and other clients load the contract without a session.
export function GET() {
  return Response.json(authOpenApiDocument());
}
