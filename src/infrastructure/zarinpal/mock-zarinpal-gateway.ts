import type {
  PaymentRequestInput,
  PaymentRequestResult,
  ReverseResult,
  UnverifiedPayment,
  VerifyResult,
  ZarinpalGateway,
} from "@/infrastructure/zarinpal/zarinpal-gateway";

export class MockZarinpalGateway implements ZarinpalGateway {
  readonly requests: PaymentRequestInput[] = [];
  unverified: UnverifiedPayment[] = [];
  nextAuthority = "S000000000000000000000000000000001";
  requestResult: PaymentRequestResult | null = null;
  verifyResult: VerifyResult | null = null;
  reverseResult: ReverseResult | null = null;
  verified = new Map<string, VerifyResult>();

  // why: tests settle a payment without calling sandbox.zarinpal.com.
  startPayUrl(authority: string): string {
    return `https://sandbox.zarinpal.com/pg/StartPay/${authority}`;
  }

  // why: initiate tests need a stored authority and the callback URL the server built.
  async requestPayment(input: PaymentRequestInput): Promise<PaymentRequestResult> {
    this.requests.push(input);
    if (this.requestResult) return this.requestResult;
    return { ok: true, authority: this.nextAuthority, fee: BigInt(0) };
  }

  // why: callback tests choose 100, 101, mismatch, or a documented rejection.
  async verifyPayment(input: { authority: string; amount: bigint }): Promise<VerifyResult> {
    const stored = this.verified.get(input.authority);
    if (stored) return stored;
    if (this.verifyResult) return this.verifyResult;
    return {
      ok: true,
      code: 100,
      refId: "201",
      maskedPan: "502229******5995",
      hashedPan: "ABC",
      fee: BigInt(0),
      amount: input.amount,
    };
  }

  // why: reverse tests cover success, documented rejection, and a missing gateway response.
  async reversePayment(): Promise<ReverseResult> {
    if (this.reverseResult) return this.reverseResult;
    return { ok: true };
  }

  // why: reconcile tests feed paid-but-unverified authorities without the live list.
  async listUnverified(): Promise<UnverifiedPayment[]> {
    return this.unverified;
  }
}
