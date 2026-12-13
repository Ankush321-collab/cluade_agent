import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { formatMinorUnits } from "@/domain/money";
import { solvePlan } from "@/domain/solver";
import { hashToken } from "@/services/auth";
import { ConflictError } from "@/services/errors";
import { updatePlan } from "@/services/plans";
import { createTestDbClient, makePlan, makeWorkspace, TestTracker } from "../factories";
import { startTestAppServer, type StartedTestServer } from "../playwright-server";

const db = createTestDbClient();
const tracker = new TestTracker();
const env = getEnv();
let server: StartedTestServer;

beforeAll(async () => {
  server = await startTestAppServer();
}, 35_000);

afterEach(async () => {
  await tracker.cleanup(db);
});

afterAll(async () => {
  await server?.close();
  await db.$disconnect();
});

async function httpMcpRpc(
  mcpUrl: string,
  payload: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return {
      status: res.status,
      body: JSON.parse(dataLines[dataLines.length - 1]) as Record<string, unknown>,
    };
  }
  return {
    status: res.status,
    body: JSON.parse(text) as Record<string, unknown>,
  };
}

async function httpCallTool(
  mcpUrl: string,
  name: string,
  args: Record<string, unknown>
) {
  const { status, body } = await httpMcpRpc(mcpUrl, {
    jsonrpc: "2.0",
    id: Math.floor(Math.random() * 100000),
    method: "tools/call",
    params: { name, arguments: args },
  });
  expect(status).toBe(200);
  const result = body.result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
  return {
    isError: Boolean(result.isError),
    data: JSON.parse(result.content[0]!.text) as Record<string, unknown>,
  };
}

describe("Phase 6 (hard): live HTTP MCP, concurrency, and edge cases", () => {
  it("runs full MCP lifecycle over live HTTP against next start", async () => {
    // 1. Create workspace over real HTTP
    const wsRes = await fetch(`${server.baseUrl}/api/workspaces`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Live HTTP MCP Crew" }),
    });
    expect(wsRes.status).toBe(201);
    const wsData = (await wsRes.json()) as {
      workspace: { id: string };
      dashboardUrl: string;
      mcpUrl: string;
    };
    tracker.trackWorkspace(wsData.workspace.id);

    expect(wsData.mcpUrl.startsWith(server.baseUrl)).toBe(true);
    expect(wsData.dashboardUrl.startsWith(server.baseUrl)).toBe(true);

    // 2. Rejects tampered MCP URL over live HTTP
    const badRes = await httpMcpRpc(`${server.baseUrl}/api/mcp/not-a-real-token`, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    });
    expect(badRes.status).toBe(401);

    // 3. Initialize + tools/list over live HTTP
    const init = await httpMcpRpc(wsData.mcpUrl, {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "live-http-test", version: "1.0.0" },
      },
    });
    expect(init.status).toBe(200);
    expect(init.body.error).toBeUndefined();

    const listTools = await httpMcpRpc(wsData.mcpUrl, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/list",
      params: {},
    });
    const tools = (
      listTools.body.result as { tools: Array<{ name: string }> }
    ).tools.map((t) => t.name);
    expect(tools.sort()).toEqual([
      "create_plan",
      "get_plan_status",
      "list_plans",
      "publish_plan",
      "simulate_change",
      "update_plan",
    ]);

    // 4. Create plan in Tokyo JPY (0-decimal currency) via live HTTP MCP
    const created = await httpCallTool(wsData.mcpUrl, "create_plan", {
      title: "Shibuya Izakaya",
      startsAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
      timezone: "Asia/Tokyo",
      currency: "JPY",
      sharedCost: 10000,
      fixedCost: 500,
      closesAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      people: [
        { name: "Ken", answer: "yes" },
        { name: "Mika", answer: "yes_if", maxCost: 4000, requiredPersonNames: ["Ren"] },
        { name: "Ren", answer: "yes_if", maxCost: 4000, requiredPersonNames: ["Mika"] },
      ],
    });
    expect(created.isError).toBe(false);
    const plan = created.data.plan as { id: string; version: number };
    expect(created.data.groupSize).toBe(3);
    // Math.ceil(10000 / 3) + 500 = 3334 + 500 = 3834
    expect(created.data.costPerHead).toBe(3834);

    // 5. list_plans + get_plan_status + simulate_change over live HTTP
    const listed = await httpCallTool(wsData.mcpUrl, "list_plans", {});
    expect((listed.data.plans as Array<{ id: string }>)).toHaveLength(1);

    const sim = await httpCallTool(wsData.mcpUrl, "simulate_change", {
      planId: plan.id,
      sharedCost: 12000,
    });
    // 12000 / 3 + 500 = 4500 > 4000 -> Mika and Ren drop -> Ken stays alone
    expect((sim.data.simulated as { groupSize: number }).groupSize).toBe(1);

    // Verify simulate did not mutate DB
    const statusAfterSim = await httpCallTool(wsData.mcpUrl, "get_plan_status", {
      planId: plan.id,
    });
    expect(statusAfterSim.data.groupSize).toBe(3);
    expect((statusAfterSim.data.plan as { version: number }).version).toBe(1);

    // 6. publish_plan over live HTTP -> participant links work over live HTTP
    const pub = await httpCallTool(wsData.mcpUrl, "publish_plan", {
      planId: plan.id,
    });
    const links = pub.data.links as Array<{ name: string; url: string }>;
    expect(links).toHaveLength(3);

    const mikaLink = links.find((l) => l.name === "Mika")!.url;
    const mikaToken = mikaLink.split("/p/").pop()!;
    const pGet = await fetch(`${server.baseUrl}/api/p/${mikaToken}`);
    expect(pGet.status).toBe(200);
    const pView = (await pGet.json()) as {
      viewer: { status: string };
      people: Array<{ name: string; status: string }>;
    };
    expect(pView.viewer.status).toBe("in");
    expect(pView.people).toHaveLength(3);

    // 7. Participant Ren flips to "no" over HTTP -> Mika cascades OUT too
    const renLink = links.find((l) => l.name === "Ren")!.url;
    const renToken = renLink.split("/p/").pop()!;
    const renPost = await fetch(`${server.baseUrl}/api/p/${renToken}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: "no" }),
    });
    expect(renPost.status).toBe(200);

    const statusAfterRenNo = await httpCallTool(wsData.mcpUrl, "get_plan_status", {
      planId: plan.id,
    });
    expect(statusAfterRenNo.data.groupSize).toBe(1);
    expect(statusAfterRenNo.data.costPerHead).toBe(10500);
  }, 35_000);

  it("handles optimistic-lock race so only one concurrent update succeeds", async () => {
    const ws = await makeWorkspace(db, tracker, "Concurrency WS");
    const created = await makePlan(db, ws.workspace.id);

    const results = await Promise.allSettled([
      updatePlan(db, ws.workspace.id, created.plan.id, 1, { sharedCost: 111111 }),
      updatePlan(db, ws.workspace.id, created.plan.id, 1, { sharedCost: 222222 }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (rejected[0]?.status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(ConflictError);
    }
  });

  it("handles 0-decimal JPY formatting, 3-node cycles, and zero-cost boundary", () => {
    expect(formatMinorUnits(3834, "JPY")).toContain("3,834");

    // 3-node cycle A -> B -> C -> A stays in; if C says no, all 3 fail
    const allIn = solvePlan({
      sharedCost: 0,
      fixedCost: 0,
      people: [
        { id: "a", name: "A", answer: "yes_if", maxCost: 0, minSize: 3, requiredPersonIds: ["b"] },
        { id: "b", name: "B", answer: "yes_if", maxCost: 0, minSize: 3, requiredPersonIds: ["c"] },
        { id: "c", name: "C", answer: "yes_if", maxCost: 0, minSize: 3, requiredPersonIds: ["a"] },
      ],
    });
    expect(allIn.inIds).toEqual(["a", "b", "c"]);
    expect(allIn.costPerHead).toBe(0);

    // 1 minor unit split across 3 rounds up to 1, failing maxCost: 0
    const roundedUpFail = solvePlan({
      sharedCost: 1,
      fixedCost: 0,
      people: [
        { id: "a", name: "A", answer: "yes_if", maxCost: 0, minSize: null, requiredPersonIds: [] },
        { id: "b", name: "B", answer: "yes", maxCost: null, minSize: null, requiredPersonIds: [] },
        { id: "c", name: "C", answer: "yes", maxCost: null, minSize: null, requiredPersonIds: [] },
      ],
    });
    expect(roundedUpFail.inIds).toEqual(["b", "c"]);
    expect(roundedUpFail.costPerHead).toBe(1);
  });

  it("rate-limits live HTTP MCP requests above RATE_LIMIT_PER_MINUTE", async () => {
    const token = "rate-limit-probe-token";
    expect(hashToken(token)).toBeTruthy();

    let hit429 = false;
    for (let i = 0; i <= env.RATE_LIMIT_PER_MINUTE; i++) {
      const res = await fetch(`${server.baseUrl}/api/mcp/${token}`, {
        method: "POST",
        headers: {
          "x-forwarded-for": "198.51.100.200",
          "Content-Type": "application/json",
        },
        body: "{}",
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  }, 20_000);
});
