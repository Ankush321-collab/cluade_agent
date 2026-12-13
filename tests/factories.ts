import type { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/config/env";
import { createPrismaClient } from "@/db/client";
import { createWorkspace } from "@/services/auth";
import { createPlan, type CreatePlanInput } from "@/services/plans";

export function createTestDbClient(): PrismaClient {
  const { TEST_DATABASE_URL } = getEnv();
  return createPrismaClient(TEST_DATABASE_URL);
}

export class TestTracker {
  private readonly workspaceIds: string[] = [];

  trackWorkspace(id: string): string {
    this.workspaceIds.push(id);
    return id;
  }

  async cleanup(db: PrismaClient): Promise<void> {
    if (this.workspaceIds.length === 0) return;
    await db.workspace.deleteMany({
      where: { id: { in: this.workspaceIds } },
    });
    this.workspaceIds.length = 0;
  }
}

export async function makeWorkspace(
  db: PrismaClient,
  tracker: TestTracker,
  name = "Test Workspace"
) {
  const created = await createWorkspace(db, { name });
  tracker.trackWorkspace(created.workspace.id);
  return created;
}

export async function makePlan(
  db: PrismaClient,
  workspaceId: string,
  overrides: Partial<CreatePlanInput> = {}
) {
  const now = Date.now();
  const defaults: CreatePlanInput = {
    title: "Weekend Turf Match",
    startsAt: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
    timezone: "Asia/Kolkata",
    currency: "INR",
    sharedCost: 300000,
    fixedCost: 10000,
    closesAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    people: [
      { name: "Aarav", answer: "yes" },
      { name: "Bhavna", answer: "yes_if", maxCost: 200000, requiredPersonNames: ["Aarav"] },
      { name: "Chirag", answer: "pending" },
    ],
  };

  return createPlan(db, workspaceId, { ...defaults, ...overrides });
}
