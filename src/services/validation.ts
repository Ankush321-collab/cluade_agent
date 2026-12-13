import { getEnv } from "@/config/env";
import { isValidCurrency, isValidTimezone } from "@/domain/schemas";
import { ANSWER_VALUES, type AnswerValue } from "@/domain/statuses";
import { ValidationError } from "@/services/errors";

export function validateText(
  value: unknown,
  fieldName: string,
  maxLength = getEnv().MAX_TEXT_LENGTH
): string {
  if (typeof value !== "string") {
    throw new ValidationError(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ValidationError(`${fieldName} cannot be empty`);
  }
  if (trimmed.length > maxLength) {
    throw new ValidationError(
      `${fieldName} exceeds maximum length of ${maxLength} characters`
    );
  }
  return trimmed;
}

export function validateNonNegativeInt(value: unknown, fieldName: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(
      `${fieldName} must be a non-negative whole integer in minor units`
    );
  }
  return value;
}

export function validatePositiveIntOrNull(
  value: unknown,
  fieldName: string
): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new ValidationError(
      `${fieldName} must be a positive integer or null`
    );
  }
  return value;
}

export function validateNonNegativeIntOrNull(
  value: unknown,
  fieldName: string
): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  return validateNonNegativeInt(value, fieldName);
}

export function validateUtcDate(value: string | Date, fieldName: string): Date {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError(`${fieldName} must be a valid date/time`);
  }
  return date;
}

export function validateTimezone(timezone: string): string {
  const trimmed = typeof timezone === "string" ? timezone.trim() : "";
  if (!isValidTimezone(trimmed)) {
    throw new ValidationError(`Unknown timezone: ${timezone}`);
  }
  return trimmed;
}

export function validateCurrency(currency: string): string {
  const upper = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (!isValidCurrency(upper)) {
    throw new ValidationError(`Invalid ISO currency code: ${currency}`);
  }
  return upper;
}

export function validateAnswer(answer: unknown): AnswerValue {
  if (
    typeof answer !== "string" ||
    !(ANSWER_VALUES as readonly string[]).includes(answer)
  ) {
    throw new ValidationError(
      `answer must be one of: ${ANSWER_VALUES.join(", ")}`
    );
  }
  return answer as AnswerValue;
}

export function validatePeopleCount(
  count: number,
  maxPeople = getEnv().MAX_PEOPLE_PER_PLAN
): void {
  if (count > maxPeople) {
    throw new ValidationError(
      `Plan exceeds maximum of ${maxPeople} people`
    );
  }
}

export interface NormalizedCondition {
  answer: AnswerValue;
  maxCost: number | null;
  minSize: number | null;
  requiredPersonIds: string[];
}

export function normalizeConditionInput(
  input: {
    answer: AnswerValue;
    maxCost?: number | null;
    minSize?: number | null;
    requiredPersonIds?: string[];
  },
  validPersonIds: Set<string>
): NormalizedCondition {
  const answer = validateAnswer(input.answer);
  const maxCost = validateNonNegativeIntOrNull(input.maxCost, "maxCost");
  const minSize = validatePositiveIntOrNull(input.minSize, "minSize");

  const rawRequired = input.requiredPersonIds ?? [];
  if (!Array.isArray(rawRequired)) {
    throw new ValidationError("requiredPersonIds must be an array");
  }

  const dedupedRequired: string[] = [];
  const seen = new Set<string>();
  for (const reqId of rawRequired) {
    if (typeof reqId !== "string" || !validPersonIds.has(reqId)) {
      throw new ValidationError(`Unknown required person: ${String(reqId)}`);
    }
    if (!seen.has(reqId)) {
      seen.add(reqId);
      dedupedRequired.push(reqId);
    }
  }

  if (answer !== "yes_if") {
    return {
      answer,
      maxCost: null,
      minSize: null,
      requiredPersonIds: [],
    };
  }

  return {
    answer,
    maxCost,
    minSize,
    requiredPersonIds: dedupedRequired,
  };
}
