import {
  assertDistinctTestDatabase,
  getEnv,
  resetEnvCache,
} from "@/config/env";

try {
  process.loadEnvFile();
} catch {
  // Environment variables may already be provided by CI or shell.
}

resetEnvCache();
const env = getEnv();
assertDistinctTestDatabase(env);
