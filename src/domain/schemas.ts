import { z } from "zod";
import { ANSWER_VALUES } from "@/domain/statuses";

export const answerSchema = z.enum(ANSWER_VALUES);

/**
 * Checks whether an IANA time zone string is recognized by Intl.DateTimeFormat.
 */
export function isValidTimezone(timezone: string): boolean {
  if (!timezone || !timezone.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether a 3-letter ISO 4217 currency code is recognized by Intl.NumberFormat.
 */
export function isValidCurrency(currency: string): boolean {
  if (!/^[A-Z]{3}$/.test(currency)) {
    return false;
  }
  try {
    new Intl.NumberFormat("en", { style: "currency", currency });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Timezone is required")
  .refine(isValidTimezone, { message: "Unknown timezone" });

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isValidCurrency, { message: "Invalid currency code" });

export const conditionFieldsSchema = z.object({
  answer: answerSchema,
  maxCost: z.number().int().nonnegative().nullable().optional(),
  minSize: z.number().int().min(1).nullable().optional(),
  requiredPersonIds: z.array(z.string().min(1)).default([]),
});
