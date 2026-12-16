import { maskPhone } from "@/domain/phone/mask-phone";
import type { SendOtpInput, SmsProvider } from "@/infrastructure/sms/sms-provider";

// why: local development needs a provider that cannot be turned on in production.
export class MockSmsProvider implements SmsProvider {
  readonly sent: SendOtpInput[] = [];

  constructor(nodeEnv: string) {
    if (nodeEnv === "production") {
      throw new Error("Mock SMS provider is blocked in production");
    }
  }

  // why: the dev server must show the code, and production never constructs this adapter.
  async sendOtp(input: SendOtpInput): Promise<void> {
    this.sent.push(input);
    console.info(
      JSON.stringify({
        sms: "mock",
        phone: maskPhone(input.phone),
        purpose: input.purpose,
        code: input.code,
      }),
    );
  }
}
