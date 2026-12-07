import { z } from "zod";
import { normalizeBdPhone, normalizeTransactionId } from "../formatters/privacy.js";

export const bdPhoneSchema = z
  .string()
  .trim()
  .transform(normalizeBdPhone)
  .refine((val) => /^01[3-9]\d{8}$/.test(val), {
    message: "Enter a valid 11-digit Bangladesh mobile number (e.g., 01712345678).",
  });

export const paisaSchema = z
  .number()
  .int("Amount must be an integer in paisa.")
  .nonnegative("Amount cannot be negative.");

export const positivePaisaSchema = z
  .number()
  .int("Amount must be an integer in paisa.")
  .positive("Amount must be greater than zero.");

export const normalizedTrxIdSchema = z
  .string()
  .trim()
  .transform(normalizeTransactionId)
  .refine((val) => /^[A-Z0-9]{6,32}$/.test(val), {
    message: "Transaction ID must be 6–32 alphanumeric characters with no spaces.",
  });

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(12),
});

export const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug format.");
