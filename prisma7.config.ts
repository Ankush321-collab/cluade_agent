import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile();
} catch {
  // Host environment (e.g. Vercel or CI) provides environment variables directly.
}

export default defineConfig({
  schema: "src/db/schema.prisma",
  migrations: {
    path: "src/db/migrations",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
