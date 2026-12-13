import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import {
  ClosedError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/services/errors";
import {
  getPlanStatus,
  listPlans,
  publishPlan,
  simulatePlanChange,
  updatePlan,
} from "@/services/plans";
import { submitResponseByToken } from "@/services/responses";
import { createTestDbClient, makePlan, makeWorkspace, TestTracker } from "../factories";

const db = createTestDbClient();
const tracker = new TestTracker();
const env = getEnv();

afterEach(async () => {
  await tracker.cleanup(db);
});

afterAll(async () => {
  await db.$disconnect();
});

describe("Phase 2: data model and services", () => {
  it("creates a plan with people and responses saved and linked", async () => {
    const ws = await makeWorkspace(db, tracker, "Organiser A");
    const created = await makePlan(db, ws.workspace.id);

    expect(created.plan.title).toBe("Weekend Turf Match");
    expect(created.plan.version).toBe(1);
    expect(created.people).toHaveLength(3);
    expect(created.inIds).toHaveLength(2);
    expect(created.costPerHead).toBe(160000);

    const listed = await listPlans(db, ws.workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.plan.id);
  });

  it("rejects negative cost, unknown timezone, and unknown required person", async () => {
    const ws = await makeWorkspace(db, tracker);

    await expect(
      makePlan(db, ws.workspace.id, { sharedCost: -100 })
    ).rejects.toThrowError(ValidationError);

    await expect(
      makePlan(db, ws.workspace.id, { timezone: "Mars/Olympus_Mons" })
    ).rejects.toThrowError(ValidationError);

    await expect(
      makePlan(db, ws.workspace.id, {
        people: [
          {
            name: "Aarav",
            answer: "yes_if",
            requiredPersonNames: ["Ghost"],
          },
        ],
      })
    ).rejects.toThrowError(ValidationError);
  });

  it("rejects plans exceeding MAX_PEOPLE_PER_PLAN or MAX_TEXT_LENGTH", async () => {
    const ws = await makeWorkspace(db, tracker);

    const tooManyPeople = Array.from(
      { length: env.MAX_PEOPLE_PER_PLAN + 1 },
      (_, idx) => ({ name: `Guest ${idx + 1}` })
    );

    await expect(
      makePlan(db, ws.workspace.id, { people: tooManyPeople })
    ).rejects.toThrowError(ValidationError);

    await expect(
      makePlan(db, ws.workspace.id, {
        title: "x".repeat(env.MAX_TEXT_LENGTH + 1),
      })
    ).rejects.toThrowError(ValidationError);
  });

  it("rejects participant response after closing time", async () => {
    const ws = await makeWorkspace(db, tracker);
    const created = await makePlan(db, ws.workspace.id, {
      closesAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await publishPlan(db, ws.workspace.id, created.plan.id);

    const person = await db.person.findFirstOrThrow({
      where: { planId: created.plan.id, name: "Chirag" },
    });

    const afterClose = new Date(Date.now() + 120_000);
    await expect(
      submitResponseByToken(
        db,
        person.linkToken,
        { answer: "yes" },
        afterClose
      )
    ).rejects.toThrowError(ClosedError);
  });

  it("rejects stale version updates without modifying anything", async () => {
    const ws = await makeWorkspace(db, tracker);
    const created = await makePlan(db, ws.workspace.id);

    const updated = await updatePlan(
      db,
      ws.workspace.id,
      created.plan.id,
      created.plan.version,
      { sharedCost: 400000 }
    );
    expect(updated.plan.version).toBe(2);
    expect(updated.plan.sharedCost).toBe(400000);

    await expect(
      updatePlan(db, ws.workspace.id, created.plan.id, 1, {
        title: "Should Not Apply",
        sharedCost: 999999,
      })
    ).rejects.toThrowError(ConflictError);

    const latest = await getPlanStatus(db, ws.workspace.id, created.plan.id);
    expect(latest.plan.title).toBe("Weekend Turf Match");
    expect(latest.plan.sharedCost).toBe(400000);
    expect(latest.plan.version).toBe(2);
  });

  it("returns NotFoundError when another workspace tries to read or update a plan", async () => {
    const wsA = await makeWorkspace(db, tracker, "Workspace A");
    const wsB = await makeWorkspace(db, tracker, "Workspace B");
    const created = await makePlan(db, wsA.workspace.id);

    await expect(
      getPlanStatus(db, wsB.workspace.id, created.plan.id)
    ).rejects.toThrowError(NotFoundError);

    await expect(
      simulatePlanChange(db, wsB.workspace.id, created.plan.id, {
        sharedCost: 0,
      })
    ).rejects.toThrowError(NotFoundError);

    await expect(
      updatePlan(db, wsB.workspace.id, created.plan.id, 1, { title: "Hijack" })
    ).rejects.toThrowError(NotFoundError);
  });

  it("rolls back the entire batch when one change in updatePlan is invalid", async () => {
    const ws = await makeWorkspace(db, tracker);
    const created = await makePlan(db, ws.workspace.id);

    await expect(
      updatePlan(db, ws.workspace.id, created.plan.id, created.plan.version, {
        title: "Partial Should Rollback",
        sharedCost: 12345,
        updateResponses: [
          {
            personId: "non-existent-id",
            answer: "yes",
          },
        ],
      })
    ).rejects.toThrowError(ValidationError);

    const reloaded = await getPlanStatus(db, ws.workspace.id, created.plan.id);
    expect(reloaded.plan.title).toBe("Weekend Turf Match");
    expect(reloaded.plan.sharedCost).toBe(300000);
    expect(reloaded.plan.version).toBe(1);
  });
});
