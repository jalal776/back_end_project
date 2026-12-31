import { z } from "zod";

const phone = z.string().min(1).max(32);
const password = z.string().min(8).max(128);
const otp = z.string().regex(/^\d{6}$/);

export const passwordLoginSchema = z.object({ phone, password });
export const otpSendSchema = z.object({
  phone,
  captchaToken: z.string().min(1).max(2048).optional(),
});
export const stepUpSendSchema = z.object({
  captchaToken: z.string().min(1).max(2048).optional(),
});
export const otpVerifySchema = z.object({
  phone,
  code: otp,
  referralCode: z.string().min(1).max(16).optional(),
});
export const passwordSetSchema = z.object({ newPassword: password });
export const passwordChangeSchema = z.object({ currentPassword: password, newPassword: password });
export const profileSchema = z.object({ fullName: z.string().max(120) });
export const stepUpSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("otp"), code: otp }),
  z.object({ method: z.literal("password"), password }),
]);
export const resetSchema = z.discriminatedUnion("step", [
  z.object({ step: z.literal("verify"), phone, code: otp }),
  z.object({ step: z.literal("confirm"), resetToken: z.string().min(20).max(256), newPassword: password }),
]);
