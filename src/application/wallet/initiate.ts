import { apiPath } from "@/config/api";
import { WalletError } from "@/domain/errors/wallet-error";
import { parseChargeAmount } from "@/domain/wallet/amount";
import { authorityMatchesSandbox } from "@/domain/wallet/authority";
import { assertDescription } from "@/domain/wallet/description";
import { signCallback } from "@/infrastructure/crypto/callback-hmac";
import { randomCorrelationKey, randomSalt } from "@/infrastructure/crypto/wallet-ids";
import { resolveChargeWallet } from "@/application/wallet/access";
import type { WalletDeps } from "@/application/wallet/deps";
import { mergeMetadata } from "@/application/wallet/metadata";
import { assertInitiateAllowed } from "@/application/wallet/rate-limit";
import { toInitiateView } from "@/application/wallet/serialize";

export type InitiateInput = {
  userId: number;
  phone: string;
  amount: unknown;
  description: string;
  teamId?: number;
};

// why: a charge is stored as pending before Zarinpal is called, then the authority is saved before the browser leaves.
export async function initiatePayment(
  deps: WalletDeps,
  input: InitiateInput,
): Promise<{ attemptId: number; paymentUrl: string }> {
  await assertInitiateAllowed(deps, input.userId);
  const amount = parseChargeAmount(input.amount);
  const description = assertDescription(input.description);
  const teamId = await resolveChargeWallet(deps, { userId: input.userId, teamId: input.teamId });
  const salt = randomSalt();
  const attempt = await deps.prisma.gatewayAttempt.create({
    data: {
      merchantCorrelationKey: randomCorrelationKey(),
      initiatorId: input.userId,
      teamId,
      type: "zarinpal",
      transactionType: "gateway_credit",
      status: "pending",
      amount,
      fee: BigInt(0),
      salt,
      metadata: { description },
    },
  });
  const callbackUrl = buildCallbackUrl(deps, { attemptId: attempt.id, amount, salt });
  await deps.prisma.gatewayAttempt.update({
    where: { id: attempt.id },
    data: { callbackUrl },
  });
  const requested = await deps.zarinpal.requestPayment({
    amount,
    description,
    callbackUrl,
    mobile: input.phone,
  });
  if (!requested.ok) {
    await failAttempt(deps, attempt.id, { gatewayCode: requested.code });
    throw new WalletError(requested.kind === "unavailable" ? "GATEWAY_UNAVAILABLE" : "GATEWAY_REJECTED");
  }
  if (!authorityMatchesSandbox(requested.authority, deps.env.ZARINPAL_SANDBOX)) {
    await failAttempt(deps, attempt.id, { gatewayCode: 100, authorityRejected: true });
    throw new WalletError("GATEWAY_REJECTED");
  }
  const saved = await deps.prisma.gatewayAttempt.update({
    where: { id: attempt.id },
    data: {
      sessionToken: requested.authority,
      fee: requested.fee,
      metadata: mergeMetadata(attempt.metadata, { description }),
    },
  });
  return toInitiateView(saved, deps.zarinpal.startPayUrl(requested.authority));
}

// why: the HMAC is attached only after the attempt id exists, and the client never supplies this URL.
function buildCallbackUrl(
  deps: WalletDeps,
  input: { attemptId: number; amount: bigint; salt: string },
): string {
  const signature = signCallback(deps.env.PAYMENT_CALLBACK_HMAC_SECRET, input);
  const base = deps.env.PAYMENT_CALLBACK_BASE_URL.replace(/\/$/, "");
  return `${base}${apiPath("/payment/callback/zarinpal")}?sig=${encodeURIComponent(signature)}`;
}

// why: a rejected request must not leave a pending row that could later be credited.
async function failAttempt(
  deps: WalletDeps,
  attemptId: number,
  extra: Record<string, unknown>,
): Promise<void> {
  const current = await deps.prisma.gatewayAttempt.findUnique({ where: { id: attemptId } });
  if (!current || current.status !== "pending") return;
  await deps.prisma.gatewayAttempt.update({
    where: { id: attemptId },
    data: { status: "failed", metadata: mergeMetadata(current.metadata, extra) },
  });
}
