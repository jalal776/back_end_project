import { docsAreEnabled, docsDisabledResponse } from "@/infrastructure/http/docs-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const page = `<!DOCTYPE html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Auth and Wallet API</title>
    <link rel="stylesheet" href="/swagger/swagger-ui.css" />
    <style>
      .swagger-ui .info .description,
      .swagger-ui .opblock-description-wrapper,
      .swagger-ui .response-col_description {
        direction: rtl;
        text-align: right;
      }
      .swagger-ui .info .description code,
      .swagger-ui .opblock-description-wrapper code {
        direction: ltr;
        unicode-bidi: isolate;
      }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/swagger/swagger-ui-bundle.js"></script>
    <script src="/swagger/swagger-ui-standalone-preset.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: "/api/v1/openapi",
        dom_id: "#swagger-ui",
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: "StandaloneLayout",
        persistAuthorization: true,
        requestInterceptor: function (request) {
          request.credentials = "include";
          return request;
        },
      });
    </script>
  </body>
</html>`;

// why: the docs page is a route handler so the Persian RTL layout does not wrap Swagger UI.
export function GET() {
  if (!docsAreEnabled()) return docsDisabledResponse();
  return new Response(page, {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
