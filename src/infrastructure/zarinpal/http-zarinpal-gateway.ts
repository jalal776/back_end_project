import type { Env } from "@/config/env";
import type {
  PaymentRequestInput,
  PaymentRequestResult,
  ReverseResult,
  UnverifiedPayment,
  VerifyResult,
  ZarinpalGateway,
} from "@/infrastructure/zarinpal/zarinpal-gateway";

const REQUEST_TIMEOUT_MS = 8_000;

type GatewayJson = {
  data?: Record<string, unknown> | unknown[];
  errors?: { code?: unknown } | unknown[];
};

// why: sandbox and production share paths; only the host changes with ZARINPAL_SANDBOX.
export function zarinpalHost(sandbox: boolean): string {
  return sandbox ? "https://sandbox.zarinpal.com" : "https://payment.zarinpal.com";
}

// why: production talks to Zarinpal REST, never GraphQL, and never logs merchant or authority values.
export function createHttpZarinpalGateway(env: Env): ZarinpalGateway {
  const host = zarinpalHost(env.ZARINPAL_SANDBOX);
  return {
    requestPayment: (input) => requestPayment(env, host, input),
    verifyPayment: (input) => verifyPayment(env, host, input),
    reversePayment: (authority) => reversePayment(env, host, authority),
    listUnverified: () => listUnverified(env, host),
    startPayUrl: (authority) => `${host}/pg/StartPay/${authority}`,
  };
}

// why: a hung gateway must not keep the initiate request open.
async function requestPayment(env: Env, host: string, input: PaymentRequestInput): Promise<PaymentRequestResult> {
  const payload = await postJson(`${host}/pg/v4/payment/request.json`, {
    merchant_id: env.ZARINPAL_MERCHANT_ID,
    amount: Number(input.amount),
    currency: "IRR",
    description: input.description,
    callback_url: input.callbackUrl,
    metadata: { mobile: input.mobile, auto_verify: false },
  });
  if (!payload) return { ok: false, kind: "unavailable", code: null };
  const code = readCode(payload);
  const authority = readString(dataRecord(payload)?.authority);
  if (code !== 100 || !authority) return { ok: false, kind: "rejected", code };
  return { ok: true, authority, fee: readBigInt(dataRecord(payload)?.fee) ?? BigInt(0) };
}

// why: verify always sends the stored amount, never a fee-adjusted or callback amount.
async function verifyPayment(
  env: Env,
  host: string,
  input: { authority: string; amount: bigint },
): Promise<VerifyResult> {
  const payload = await postJson(`${host}/pg/v4/payment/verify.json`, {
    merchant_id: env.ZARINPAL_MERCHANT_ID,
    amount: Number(input.amount),
    authority: input.authority,
  });
  if (!payload) return { ok: false, kind: "unavailable", code: null, amount: null };
  const data = dataRecord(payload);
  const code = readCode(payload);
  const amount = readBigInt(data?.amount);
  if (code === 100 || code === 101) {
    return {
      ok: true,
      code,
      refId: readRefId(data?.ref_id),
      maskedPan: readString(data?.card_pan),
      hashedPan: readString(data?.card_hash),
      fee: readBigInt(data?.fee),
      amount,
    };
  }
  return { ok: false, kind: "rejected", code, amount };
}

// why: reverse sends only merchant_id and authority, matching the live reverse contract.
async function reversePayment(env: Env, host: string, authority: string): Promise<ReverseResult> {
  const payload = await postJson(`${host}/pg/v4/payment/reverse.json`, {
    merchant_id: env.ZARINPAL_MERCHANT_ID,
    authority,
  });
  if (!payload) return { ok: false, kind: "unavailable", code: null };
  const code = readCode(payload);
  if (code === 100) return { ok: true };
  return { ok: false, kind: "rejected", code };
}

// why: unverified lists paid authorities; the caller still has to verify before crediting.
async function listUnverified(env: Env, host: string): Promise<UnverifiedPayment[]> {
  const payload = await postJson(`${host}/pg/v4/payment/unVerified.json`, {
    merchant_id: env.ZARINPAL_MERCHANT_ID,
  });
  if (!payload) return [];
  const data = dataRecord(payload);
  const rows = Array.isArray(data?.authorities) ? data.authorities : [];
  const payments: UnverifiedPayment[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const authority = readString(record.authority);
    const amount = readBigInt(record.amount);
    if (!authority || amount === null) continue;
    payments.push({ authority, amount });
  }
  return payments;
}

// why: network and parse failures are unavailable, not a documented gateway rejection.
async function postJson(url: string, body: Record<string, unknown>): Promise<GatewayJson | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return (await response.json()) as GatewayJson;
  } catch {
    return null;
  }
}

// why: success and error payloads both carry a numeric code, sometimes nested under errors.
function readCode(payload: GatewayJson): number | null {
  const dataCode = readNumber(dataRecord(payload)?.code);
  if (dataCode !== null) return dataCode;
  if (payload.errors && !Array.isArray(payload.errors)) return readNumber(payload.errors.code);
  return null;
}

// why: Zarinpal sometimes returns data as an empty array on failure.
function dataRecord(payload: GatewayJson): Record<string, unknown> | null {
  if (!payload.data || Array.isArray(payload.data) || typeof payload.data !== "object") return null;
  return payload.data;
}

// why: gateway fields are untyped JSON and must be narrowed before they touch the ledger.
function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

// why: codes and amounts may arrive as numbers or numeric strings.
function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) return Number(value);
  return null;
}

// why: rial amounts stay bigint even when the gateway sends a JSON number.
function readBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  return null;
}

// why: ref_id is stored as text so a large integer is not rounded by JSON.
function readRefId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return readString(value);
}
