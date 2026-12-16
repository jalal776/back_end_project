import type { Env } from "@/config/env";
import { createHttpSmsProvider } from "@/infrastructure/sms/http-sms-provider";
import { MockSmsProvider } from "@/infrastructure/sms/mock-sms-provider";
import type { SmsProvider } from "@/infrastructure/sms/sms-provider";

// why: the driver switch stays in one place so routes never construct a provider themselves.
export function createSmsProvider(env: Env): SmsProvider {
  if (env.SMS_PROVIDER_DRIVER === "mock") return new MockSmsProvider(env.NODE_ENV);
  return createHttpSmsProvider({
    baseUrl: env.SMS_PROVIDER_BASE_URL,
    apiKey: env.SMS_PROVIDER_API_KEY,
    sender: env.SMS_SENDER_NUMBER,
  });
}
