import { formatMinorUnits } from "@/domain/money";

/**
 * Formats an ISO timestamp into the plan's configured IANA timezone.
 */
export function formatInTimezone(isoDate: string, timezone: string): string {
  try {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return isoDate;
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(date);
  } catch {
    return isoDate;
  }
}

/**
 * Formats minor units for display while guarding against incomplete draft currency codes.
 */
export function safeFormatMoney(
  minorUnits: number | null,
  currency: string
): string {
  if (minorUnits === null) return "—";
  try {
    return formatMinorUnits(minorUnits, currency);
  } catch {
    return `${minorUnits} ${currency}`;
  }
}

/**
 * Converts a Date or ISO string to an HTML datetime-local string in UTC.
 */
export function toDateTimeLocalValue(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 16);
}
