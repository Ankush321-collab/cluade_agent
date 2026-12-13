import { z } from "zod";

const nonEmptyUrl = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .trim()
    .min(1, `${name} is required`)
    .refine(
      (value) => {
        try {
          new URL(value);
          return true;
        } catch {
          return false;
        }
      },
      { message: `${name} must be a valid URL` }
    );

const positiveInt = (name: string) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null || String(value).trim() === "") {
        return undefined;
      }
      return Number(value);
    },
    z
      .number({ error: `${name} is required` })
      .int(`${name} must be an integer`)
      .positive(`${name} must be greater than 0`)
  );

export const envSchema = z.object({
  DATABASE_URL: nonEmptyUrl("DATABASE_URL"),
  TEST_DATABASE_URL: nonEmptyUrl("TEST_DATABASE_URL"),
  APP_BASE_URL: nonEmptyUrl("APP_BASE_URL"),
  TOKEN_BYTES: positiveInt("TOKEN_BYTES"),
  POLL_INTERVAL_MS: positiveInt("POLL_INTERVAL_MS"),
  MAX_PEOPLE_PER_PLAN: positiveInt("MAX_PEOPLE_PER_PLAN"),
  MAX_TEXT_LENGTH: positiveInt("MAX_TEXT_LENGTH"),
  RATE_LIMIT_PER_MINUTE: positiveInt("RATE_LIMIT_PER_MINUTE"),
});

export type AppEnv = z.infer<typeof envSchema>;

export const REQUIRED_ENV_KEYS = [
  "DATABASE_URL",
  "TEST_DATABASE_URL",
  "APP_BASE_URL",
  "TOKEN_BYTES",
  "POLL_INTERVAL_MS",
  "MAX_PEOPLE_PER_PLAN",
  "MAX_TEXT_LENGTH",
  "RATE_LIMIT_PER_MINUTE",
] as const;

/**
 * Parses and validates all required environment variables.
 * Throws an Error naming every missing or invalid setting.
 */
export function parseEnv(
  rawEnv: Record<string, string | undefined> = process.env
): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const key = issue.path.join(".") || "ENV";
        return `${key}: ${issue.message}`;
      })
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

let cachedEnv: AppEnv | null = null;

/**
 * Validates and caches runtime environment settings on first access.
 */
export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

/**
 * Resets cached environment settings (used in tests).
 */
export function resetEnvCache(): void {
  cachedEnv = null;
}

/**
 * Ensures tests never run against the primary database.
 */
export function assertDistinctTestDatabase(env: Pick<AppEnv, "DATABASE_URL" | "TEST_DATABASE_URL">): void {
  const normalize = (raw: string): string => {
    const url = new URL(raw);
    url.searchParams.sort();
    return url.toString();
  };
  if (normalize(env.TEST_DATABASE_URL) === normalize(env.DATABASE_URL)) {
    throw new Error(
      "Refusing to run tests: TEST_DATABASE_URL must not equal DATABASE_URL"
    );
  }
}
