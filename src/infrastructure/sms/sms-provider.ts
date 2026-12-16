import type { OtpPurpose } from "@/infrastructure/redis/otp-store";

export type SendOtpInput = {
  phone: string;
  code: string;
  purpose: OtpPurpose;
  expiresInSeconds: number;
};

// why: login code stays independent of any one Iranian SMS gateway.
export interface SmsProvider {
  sendOtp(input: SendOtpInput): Promise<void>;
}
