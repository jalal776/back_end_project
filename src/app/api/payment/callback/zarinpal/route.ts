import { NextResponse } from "next/server";
import { handlePaymentCallback } from "@/application/wallet/callback";
import { getWalletDeps } from "@/application/wallet/deps";
import { requestIp } from "@/infrastructure/http/request";
import { runRoute } from "@/infrastructure/http/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// why: Zarinpal returns the browser with a GET; HMAC replaces CSRF on this one route.
export async function GET(request: Request) {
  return runRoute(request, async () => {
    const deps = getWalletDeps();
    const url = new URL(request.url);
    const outcome = await handlePaymentCallback(deps, {
      authority: url.searchParams.get("Authority"),
      status: url.searchParams.get("Status"),
      signature: url.searchParams.get("sig"),
      ip: requestIp(request, deps.env.TRUSTED_PROXY_IP_HEADER),
    });
    const redirectTo = new URL(deps.env.APP_URL);
    redirectTo.searchParams.set("payment", outcome.payment);
    redirectTo.searchParams.set("code", outcome.code);
    return NextResponse.redirect(redirectTo);
  });
}
