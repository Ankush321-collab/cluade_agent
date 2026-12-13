import { getEnv } from "@/config/env";

/**
 * Validates required runtime configuration when the Next.js server starts.
 */
export function register(): void {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  getEnv();
}
