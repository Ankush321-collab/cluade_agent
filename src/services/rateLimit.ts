import { getEnv } from "@/config/env";
import { RateLimitError } from "@/services/errors";

const WINDOW_MS = 60_000;

const globalBuckets = globalThis as unknown as {
  pakkaplanRateLimitBuckets?: Map<string, number[]>;
};

function getBuckets(): Map<string, number[]> {
  if (!globalBuckets.pakkaplanRateLimitBuckets) {
    globalBuckets.pakkaplanRateLimitBuckets = new Map<string, number[]>();
  }
  return globalBuckets.pakkaplanRateLimitBuckets;
}

/**
 * Extracts a client identifier from standard forwarding headers without logging tokens.
 */
export function getClientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

/**
 * Enforces RATE_LIMIT_PER_MINUTE per client IP and route bucket.
 */
export function enforceRateLimit(
  request: Request,
  bucket: string,
  limit = getEnv().RATE_LIMIT_PER_MINUTE,
  now = Date.now()
): void {
  const buckets = getBuckets();
  const key = `${bucket}:${getClientKey(request)}`;
  const cutoff = now - WINDOW_MS;

  const existing = buckets.get(key) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= limit) {
    buckets.set(key, recent);
    throw new RateLimitError(
      `Rate limit of ${limit} requests per minute exceeded`
    );
  }

  recent.push(now);
  buckets.set(key, recent);
}

/**
 * Clears in-memory rate-limit counters (used in tests).
 */
export function resetRateLimiter(): void {
  getBuckets().clear();
}
