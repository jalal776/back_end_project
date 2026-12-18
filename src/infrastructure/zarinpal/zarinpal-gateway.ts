export type PaymentRequestInput = {
  amount: bigint;
  description: string;
  callbackUrl: string;
  mobile: string;
};

export type PaymentRequestResult =
  | { ok: true; authority: string; fee: bigint }
  | { ok: false; kind: "rejected" | "unavailable"; code: number | null };

export type VerifyResult =
  | {
      ok: true;
      code: 100 | 101;
      refId: string | null;
      maskedPan: string | null;
      hashedPan: string | null;
      fee: bigint | null;
      amount: bigint | null;
    }
  | { ok: false; kind: "rejected" | "unavailable"; code: number | null; amount: bigint | null };

export type ReverseResult =
  | { ok: true }
  | { ok: false; kind: "rejected" | "unavailable"; code: number | null };

export type UnverifiedPayment = {
  authority: string;
  amount: bigint;
};

// why: wallet flows talk to one gateway port so tests can settle payments without the network.
export interface ZarinpalGateway {
  requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult>;
  verifyPayment(input: { authority: string; amount: bigint }): Promise<VerifyResult>;
  reversePayment(authority: string): Promise<ReverseResult>;
  listUnverified(): Promise<UnverifiedPayment[]>;
  startPayUrl(authority: string): string;
}
