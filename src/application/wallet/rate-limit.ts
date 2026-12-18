import { AuthError } from "@/domain/errors/auth-error";
import { incrementWindow } from "@/infrastructure/redis/rate-limit";
import { redisKeys } from "@/infrastructure/redis/keys";
import type { WalletDeps } from "@/application/wallet/deps";

// why: payment initiate is expensive and must not be opened in a tight loop.
export async function assertInitiateAllowed(deps: WalletDeps, userId: number): Promise<void> {
  const count = await incrementWindow(
    deps.redis,
    redisKeys.paymentInitiate(userId),
    deps.env.PAYMENT_RATE_WINDOW_SECONDS * 1000,
  );
  if (count > deps.env.PAYMENT_INITIATE_MAX_PER_WINDOW) throw new AuthError("RATE_LIMITED");
}

// why: the unauthenticated callback is rate-limited by client address.
export async function assertCallbackAllowed(deps: WalletDeps, ip: string): Promise<void> {
  const count = await incrementWindow(
    deps.redis,
    redisKeys.paymentCallback(ip),
    deps.env.PAYMENT_RATE_WINDOW_SECONDS * 1000,
  );
  if (count > deps.env.PAYMENT_CALLBACK_MAX_PER_WINDOW) throw new AuthError("RATE_LIMITED");
}
