import type { AuthDeps } from "@/application/auth/deps";
import { getDeps } from "@/application/auth/deps";
import { createHttpZarinpalGateway } from "@/infrastructure/zarinpal/http-zarinpal-gateway";
import type { ZarinpalGateway } from "@/infrastructure/zarinpal/zarinpal-gateway";

export type WalletDeps = AuthDeps & {
  zarinpal: ZarinpalGateway;
};

// why: wallet routes share the auth composition root and add the payment gateway.
export function getWalletDeps(): WalletDeps {
  const deps = getDeps();
  return { ...deps, zarinpal: createHttpZarinpalGateway(deps.env) };
}
