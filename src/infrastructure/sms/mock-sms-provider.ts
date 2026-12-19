import { maskPhone } from "@/domain/phone/mask-phone";
import type { SendOtpInput, SmsProvider } from "@/infrastructure/sms/sms-provider";

// why: local development needs a provider that cannot be turned on in production.
export class MockSmsProvider implements SmsProvider {
  readonly sent: SendOtpInput[] = [];
  private readonly nodeEnv: string;

  constructor(nodeEnv: string) {
    if (nodeEnv === "production") {
      throw new Error("Mock SMS provider is blocked in production");
    }
    this.nodeEnv = nodeEnv;
  }

  // why: local development still needs the code on the console, and tests read it from memory.
  async sendOtp(input: SendOtpInput): Promise<void> {
    this.sent.push(input);
    const payload: Record<string, string> = {
      sms: "mock",
      phone: maskPhone(input.phone),
      purpose: input.purpose,
    };
    if (this.nodeEnv === "development") payload.code = input.code;
    console.info(JSON.stringify(payload));
  }
}
