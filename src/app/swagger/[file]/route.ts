import { readFile } from "node:fs/promises";
import path from "node:path";
import { docsAreEnabled, docsDisabledResponse } from "@/infrastructure/http/docs-access";

export const runtime = "nodejs";

const types: Record<string, string> = {
  "swagger-ui.css": "text/css; charset=utf-8",
  "swagger-ui-bundle.js": "text/javascript; charset=utf-8",
  "swagger-ui-standalone-preset.js": "text/javascript; charset=utf-8",
  "favicon-32x32.png": "image/png",
  "favicon-16x16.png": "image/png",
};

// why: Swagger UI is served from the installed package, and only named files can be read.
export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  if (!docsAreEnabled()) return docsDisabledResponse();
  const { file } = await context.params;
  const contentType = types[file];
  if (!contentType) return new Response("Not found", { status: 404 });
  const root = path.resolve(process.cwd(), "node_modules", "swagger-ui-dist");
  const full = path.resolve(root, file);
  if (path.dirname(full) !== root) return new Response("Not found", { status: 404 });
  const body = await readFile(full);
  return new Response(body, {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=86400",
    },
  });
}
