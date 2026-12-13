import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { handleMcpHttpRequest } from "@/services/mcp";
import { getPlanStatus } from "@/services/plans";
import { createTestDbClient, makeWorkspace, TestTracker } from "../factories";

const db = createTestDbClient();
const tracker = new TestTracker();

afterEach(async () => {
  await tracker.cleanup(db);
});

afterAll(async () => {
  await db.$disconnect();
});

async function parseMcpResponse(response: Response): Promise<Record<string, unknown>> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return JSON.parse(dataLines[dataLines.length - 1]) as Record<string, unknown>;
  }
  return JSON.parse(text) as Record<string, unknown>;
}

async function rpc(token: string, id: number, method: string, params: unknown) {
  const { APP_BASE_URL } = getEnv();
  const request = new Request(`${APP_BASE_URL}/api/mcp/${token}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  const response = await handleMcpHttpRequest(request, token, db);
  const body = await parseMcpResponse(response);
  return { status: response.status, body };
}

async function callTool(
  token: string,
  name: string,
  args: Record<string, unknown>
) {
  const res = await rpc(token, 10, "tools/call", { name, arguments: args });
  const result = res.body.result as
    | { isError?: boolean; content: Array<{ text: string }> }
    | undefined;
  return {
    httpStatus: res.status,
    rpcError: res.body.error as { message?: string } | undefined,
    isError: Boolean(result?.isError),
    text: result?.content?.[0]?.text ?? "",
  };
}

describe("Phase 3: PakkaPlan MCP tools", () => {
  it("refuses missing or wrong workspace tokens", async () => {
    const bad = await rpc("definitely-wrong-token", 1, "tools/list", {});
    expect(bad.status).toBe(401);
    expect(String(bad.body.error)).toContain("Access refused");

    const empty = await handleMcpHttpRequest(
      new Request(`${getEnv().APP_BASE_URL}/api/mcp/`, { method: "POST" }),
      "",
      db
    );
    expect(empty.status).toBe(401);
  });

  it("exposes exactly the six PakkaPlan tools without ping", async () => {
    const ws = await makeWorkspace(db, tracker, "Tool List WS");
    const listRes = await rpc(ws.rawToken, 2, "tools/list", {});
    expect(listRes.status).toBe(200);

    const tools = (
      listRes.body.result as {
        tools: Array<{ name: string; inputSchema: unknown }>;
      }
    ).tools;

    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "create_plan",
      "get_plan_status",
      "list_plans",
      "publish_plan",
      "simulate_change",
      "update_plan",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined();
    }
  });

  it("supports create_plan, list_plans, get_plan_status, simulate_change, update_plan, and publish_plan", async () => {
    const ws = await makeWorkspace(db, tracker, "Goa Trip");
    const startsAt = new Date(Date.now() + 72 * 3600_000).toISOString();
    const closesAt = new Date(Date.now() + 24 * 3600_000).toISOString();

    const createdCall = await callTool(ws.rawToken, "create_plan", {
      title: "Beach Villa",
      startsAt,
      timezone: "Asia/Kolkata",
      currency: "INR",
      sharedCost: 600000,
      fixedCost: 0,
      closesAt,
      people: [
        { name: "Aditi", answer: "yes" },
        { name: "Bharat", answer: "yes_if", maxCost: 250000 },
        { name: "Chetan", answer: "yes_if", maxCost: 200000 },
      ],
    });
    expect(createdCall.isError).toBe(false);
    const created = JSON.parse(createdCall.text) as {
      plan: { id: string; version: number };
      dashboardUrl: string;
      inIds: string[];
      people: Array<{ id: string; name: string }>;
    };
    expect(created.plan.version).toBe(1);
    expect(created.dashboardUrl).toContain("/dashboard?token=");
    expect(created.inIds).toHaveLength(3);

    const listCall = await callTool(ws.rawToken, "list_plans", {});
    expect(listCall.isError).toBe(false);
    const listed = JSON.parse(listCall.text) as { plans: Array<{ id: string }> };
    expect(listed.plans.map((p) => p.id)).toEqual([created.plan.id]);

    const statusCall = await callTool(ws.rawToken, "get_plan_status", {
      planId: created.plan.id,
    });
    expect(statusCall.isError).toBe(false);
    expect(JSON.parse(statusCall.text).costPerHead).toBe(200000);

    // Simulate raising sharedCost to 750000 (750000 / 3 = 250000 -> Chetan drops -> 750000 / 2 = 375000 -> Bharat drops -> Aditi stays alone!)
    const simCall = await callTool(ws.rawToken, "simulate_change", {
      planId: created.plan.id,
      sharedCost: 750000,
    });
    expect(simCall.isError).toBe(false);
    const sim = JSON.parse(simCall.text) as {
      simulated: { groupSize: number; inIds: string[] };
    };
    expect(sim.simulated.groupSize).toBe(1);

    // Ensure simulate_change left DB completely unchanged
    const dbAfterSim = await getPlanStatus(db, ws.workspace.id, created.plan.id);
    expect(dbAfterSim.plan.sharedCost).toBe(600000);
    expect(dbAfterSim.plan.version).toBe(1);
    expect(dbAfterSim.groupSize).toBe(3);

    // Update plan with current version
    const updateCall = await callTool(ws.rawToken, "update_plan", {
      planId: created.plan.id,
      expectedVersion: 1,
      sharedCost: 450000,
    });
    expect(updateCall.isError).toBe(false);
    const updated = JSON.parse(updateCall.text) as {
      plan: { version: number; sharedCost: number };
      costPerHead: number;
    };
    expect(updated.plan.version).toBe(2);
    expect(updated.costPerHead).toBe(150000);

    // Publish plan returns one unique link per person
    const pubCall = await callTool(ws.rawToken, "publish_plan", {
      planId: created.plan.id,
    });
    expect(pubCall.isError).toBe(false);
    const pub = JSON.parse(pubCall.text) as {
      published: boolean;
      links: Array<{ personId: string; name: string; url: string }>;
    };
    expect(pub.published).toBe(true);
    expect(pub.links).toHaveLength(3);
    expect(new Set(pub.links.map((l) => l.url)).size).toBe(3);
  });

  it("returns readable errors for invalid inputs, stale versions, and failed batch updates", async () => {
    const ws = await makeWorkspace(db, tracker, "Validation WS");
    const startsAt = new Date(Date.now() + 72 * 3600_000).toISOString();
    const closesAt = new Date(Date.now() + 24 * 3600_000).toISOString();

    // Invalid create_plan (bad timezone)
    const badCreate = await callTool(ws.rawToken, "create_plan", {
      title: "Bad TZ",
      startsAt,
      timezone: "Invalid/Zone",
      currency: "USD",
      sharedCost: 1000,
      fixedCost: 0,
      closesAt,
      people: [{ name: "Alice" }],
    });
    expect(badCreate.isError).toBe(true);
    expect(badCreate.text).toContain("VALIDATION_ERROR");

    // Valid create_plan
    const goodCreate = await callTool(ws.rawToken, "create_plan", {
      title: "Real Plan",
      startsAt,
      timezone: "UTC",
      currency: "USD",
      sharedCost: 2000,
      fixedCost: 0,
      closesAt,
      people: [{ name: "Alice", answer: "yes" }],
    });
    const planId = JSON.parse(goodCreate.text).plan.id as string;

    // Invalid get_plan_status
    const badStatus = await callTool(ws.rawToken, "get_plan_status", {
      planId: "nonexistent-plan",
    });
    expect(badStatus.isError).toBe(true);
    expect(badStatus.text).toContain("NOT_FOUND");

    // Invalid simulate_change
    const badSim = await callTool(ws.rawToken, "simulate_change", {
      planId,
      removePersonIds: ["unknown-person"],
    });
    expect(badSim.isError).toBe(true);
    expect(badSim.text).toContain("VALIDATION_ERROR");

    // Batch update with one bad change rolls back entirely
    const badUpdate = await callTool(ws.rawToken, "update_plan", {
      planId,
      expectedVersion: 1,
      title: "Should Rollback",
      updateResponses: [{ personId: "bad-id", answer: "yes" }],
    });
    expect(badUpdate.isError).toBe(true);
    const unchanged = await getPlanStatus(db, ws.workspace.id, planId);
    expect(unchanged.plan.title).toBe("Real Plan");
    expect(unchanged.plan.version).toBe(1);

    // Valid update bumps version, stale update is rejected
    await callTool(ws.rawToken, "update_plan", {
      planId,
      expectedVersion: 1,
      sharedCost: 3000,
    });
    const staleUpdate = await callTool(ws.rawToken, "update_plan", {
      planId,
      expectedVersion: 1,
      sharedCost: 9999,
    });
    expect(staleUpdate.isError).toBe(true);
    expect(staleUpdate.text).toContain("VERSION_CONFLICT");

    // Invalid publish_plan
    const badPub = await callTool(ws.rawToken, "publish_plan", {
      planId: "missing-plan",
    });
    expect(badPub.isError).toBe(true);
    expect(badPub.text).toContain("NOT_FOUND");
  });
});
