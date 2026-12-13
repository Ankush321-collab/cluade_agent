/**
 * Canonical participant response values.
 */
export const ANSWER_VALUES = ["pending", "yes", "yes_if", "no"] as const;
export type AnswerValue = (typeof ANSWER_VALUES)[number];

/**
 * Canonical solver outcomes for each person in a plan.
 */
export const RESULT_STATUSES = ["in", "out"] as const;
export type ResultStatus = (typeof RESULT_STATUSES)[number];

/**
 * Canonical reasons why a person is not in the confirmed group.
 */
export const OUT_REASONS = [
  "not_responded",
  "said_no",
  "missing_required",
  "over_budget",
  "below_min_size",
] as const;
export type OutReason = (typeof OUT_REASONS)[number];
