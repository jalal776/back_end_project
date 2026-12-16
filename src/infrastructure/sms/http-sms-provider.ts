import { AuthError } from "@/domain/errors/auth-error";
import type { SendOtpInput, SmsProvider } from "@/infrastructure/sms/sms-provider";

export type HttpSmsConfig = {
  baseUrl: string;
  apiKey: string;
  sender: string;
};

// why: production talks to a gateway through env config instead of a hard-coded vendor SDK.
export function createHttpSmsProvider(config: HttpSmsConfig): SmsProvider {
  return {
    async sendOtp(input: SendOtpInput): Promise<void> {
      await postSms(config, input);
    },
  };
}

// why: a hung gateway must not hold the auth request open.
async function postSms(config: HttpSmsConfig, input: SendOtpInput): Promise<void> {
  try {
    const response = await fetch(config.baseUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        to: input.phone,
        sender: config.sender,
        purpose: input.purpose,
        expiresInSeconds: input.expiresInSeconds,
        text: `کد تأیید: ${input.code}`,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new AuthError("SMS_SEND_FAILED");
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("SMS_SEND_FAILED");
  }
}
