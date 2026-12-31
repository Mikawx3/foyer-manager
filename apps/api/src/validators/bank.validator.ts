import { z } from "zod";

export const bankHouseholdParamSchema = z.object({
  id: z.string().cuid(),
});

export const bankConnectionParamsSchema = z.object({
  id: z.string().cuid(),
  connectionId: z.string().cuid(),
});

export const followBankAccountsSchema = z.object({
  accountIds: z.array(z.string().cuid()).min(1).max(50),
});

export const bankTransactionParamsSchema = z.object({
  id: z.string().cuid(),
  transactionId: z.string().cuid(),
});

export const listInstitutionsQuerySchema = z.object({
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .default("FR")
    .transform((value) => value.toUpperCase()),
});

export const startBankConnectionSchema = z.object({
  aspspName: z.string().trim().min(1).max(200),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .transform((value) => value.toUpperCase()),
  language: z.enum(["fr", "en"]).optional(),
});

export const listBankTransactionsQuerySchema = z.object({
  status: z.enum(["pending", "imported", "ignored"]).default("pending"),
});

export const bankCompletionSchema = z.object({
  state: z.string().max(2000).optional(),
  code: z.string().max(2000).optional(),
  error: z.string().max(200).optional(),
});
