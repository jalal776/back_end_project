import { z } from "zod";

export const createWalletSchema = z.object({
  displayName: z.string().min(1).max(120),
});

export const initiatePaymentSchema = z.object({
  amount: z.union([z.number().int(), z.string().regex(/^\d+$/)]),
  description: z.string().min(1).max(500),
  teamId: z.number().int().positive().optional(),
});

export const reversePaymentSchema = z.object({
  transactionId: z.number().int().positive(),
});

export const createRefundSchema = z.object({
  transactionId: z.number().int().positive(),
  cardNumber: z.string().min(1).max(32),
});
