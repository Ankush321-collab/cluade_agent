/**
 * Validates that a money or count value is a non-negative safe integer.
 */
export function assertNonNegativeInteger(value: number, fieldName: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative whole integer`);
  }
}

/**
 * Computes per-head cost in whole minor units, rounding sharedCost up evenly.
 * Requires groupSize > 0.
 */
export function computeCostPerHead(
  sharedCost: number,
  fixedCost: number,
  groupSize: number
): number {
  assertNonNegativeInteger(sharedCost, "sharedCost");
  assertNonNegativeInteger(fixedCost, "fixedCost");
  if (!Number.isSafeInteger(groupSize) || groupSize <= 0) {
    throw new Error("groupSize must be a positive integer");
  }
  const sharedPerHead =
    sharedCost === 0 ? 0 : Math.floor((sharedCost + groupSize - 1) / groupSize);
  return sharedPerHead + fixedCost;
}

/**
 * Formats an amount stored in whole minor units using the plan's ISO currency.
 */
export function formatMinorUnits(minorUnits: number, currency: string): string {
  assertNonNegativeInteger(minorUnits, "minorUnits");
  const formatter = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const divisor = 10 ** fractionDigits;
  return formatter.format(minorUnits / divisor);
}
