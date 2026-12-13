import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { checkDatabaseHealth, createPrismaClient } from "@/db/client";
import { GET as healthGet } from "@/app/api/health/route";

const env = getEnv();
const testClient = createPrismaClient(env.TEST_DATABASE_URL);

afterAll(async () => {
  await testClient.$disconnect();
});

describe("Phase 0: database health check", () => {
  it("connects to TEST_DATABASE_URL and passes checkDatabaseHealth", async () => {
    const result = await checkDatabaseHealth(testClient);
    expect(result).toEqual({ ok: true });
  });

  it("returns 200 ok from GET /api/health", async () => {
    const req = new NextRequest(`${env.APP_BASE_URL}/api/health`);
    const res = await healthGet(req);
    const body = (await res.json()) as { ok: boolean; database?: string };

    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: true, database: "connected" });
  });
});
