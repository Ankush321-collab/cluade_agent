import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertDistinctTestDatabase,
  parseEnv,
  REQUIRED_ENV_KEYS,
} from "@/config/env";

const VALID_ENV: Record<string, string> = {
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/pakkaplan",
  TEST_DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/pakkaplan_test",
  APP_BASE_URL: "http://localhost:3000",
  TOKEN_BYTES: "32",
  POLL_INTERVAL_MS: "3000",
  MAX_PEOPLE_PER_PLAN: "50",
  MAX_TEXT_LENGTH: "200",
  RATE_LIMIT_PER_MINUTE: "60",
};

describe("Phase 0: environment validation", () => {
  it("accepts a complete, valid configuration", () => {
    const parsed = parseEnv(VALID_ENV);
    expect(parsed.TOKEN_BYTES).toBe(32);
    expect(parsed.MAX_PEOPLE_PER_PLAN).toBe(50);
  });

  it.each(REQUIRED_ENV_KEYS)(
    "throws and names %s when that required setting is missing",
    (missingKey) => {
      const partial = { ...VALID_ENV };
      delete partial[missingKey];

      expect(() => parseEnv(partial)).toThrowError(missingKey);
    }
  );

  it("refuses when TEST_DATABASE_URL equals DATABASE_URL", () => {
    expect(() =>
      assertDistinctTestDatabase({
        DATABASE_URL: VALID_ENV.DATABASE_URL,
        TEST_DATABASE_URL: VALID_ENV.DATABASE_URL,
      })
    ).toThrowError(/TEST_DATABASE_URL/);
  });

  it("stops server startup instrumentation and names the missing setting", () => {
    const envWithoutSetting: NodeJS.ProcessEnv = {
      ...process.env,
      ...VALID_ENV,
      NEXT_PHASE: "",
    };
    delete envWithoutSetting.RATE_LIMIT_PER_MINUTE;

    const tsxCli = path.resolve(
      process.cwd(),
      "node_modules",
      "tsx",
      "dist",
      "cli.mjs"
    );

    let failed = false;
    let output = "";
    try {
      execFileSync(
        process.execPath,
        [
          tsxCli,
          "-e",
          'import { register } from "./src/instrumentation"; register();',
        ],
        {
          cwd: process.cwd(),
          env: envWithoutSetting,
          encoding: "utf8",
          stdio: "pipe",
        }
      );
    } catch (error) {
      failed = true;
      const err = error as { stderr?: string; stdout?: string; message?: string };
      output = `${err.stderr ?? ""}\n${err.stdout ?? ""}\n${err.message ?? ""}`;
    }

    expect(failed).toBe(true);
    expect(output).toContain("RATE_LIMIT_PER_MINUTE");
  }, 15_000);
});
