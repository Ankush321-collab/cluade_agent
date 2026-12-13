import { chromium, type Browser } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "@/services/auth";
import { handleMcpHttpRequest } from "@/services/mcp";
import { createTestDbClient, makePlan, makeWorkspace, TestTracker } from "../factories";
import { startTestAppServer, type StartedTestServer } from "../playwright-server";

const db = createTestDbClient();
const tracker = new TestTracker();
let server: StartedTestServer;
let browser: Browser;

beforeAll(async () => {
  server = await startTestAppServer();
  browser = await chromium.launch({ headless: true });
}, 35_000);

afterEach(async () => {
  await tracker.cleanup(db);
});

afterAll(async () => {
  await browser?.close();
  await server?.close();
  await db.$disconnect();
});

async function callMcpGetPlanStatus(token: string, planId: string) {
  const req = new Request(`${server.baseUrl}/api/mcp/${token}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_plan_status", arguments: { planId } },
    }),
  });
  const res = await handleMcpHttpRequest(req, token, db);
  const text = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  let json: Record<string, unknown>;
  if (contentType.includes("text/event-stream")) {
    const lines = text
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    json = JSON.parse(lines[lines.length - 1]) as Record<string, unknown>;
  } else {
    json = JSON.parse(text) as Record<string, unknown>;
  }
  const result = json.result as { content: Array<{ text: string }> };
  return JSON.parse(result.content[0]!.text) as {
    plan: { title: string; sharedCost: number; version: number };
    costPerHead: number | null;
    people: Array<{ name: string }>;
  };
}

describe("Phase 4: organiser dashboard", () => {
  it("creates a workspace in browser, shows URLs once, and checks 375px layout", async () => {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    try {
      await page.goto(server.baseUrl);
      await page.fill("#workspace-name", "Friday Crew");
      await page.click('button[type="submit"]');

      const dashboardUrlEl = page.getByTestId("dashboard-url");
      const mcpUrlEl = page.getByTestId("mcp-url");
      await dashboardUrlEl.waitFor();

      const dashboardUrl = (await dashboardUrlEl.textContent()) ?? "";
      const mcpUrl = (await mcpUrlEl.textContent()) ?? "";

      expect(dashboardUrl).toContain("/dashboard?token=");
      expect(mcpUrl).toContain("/api/mcp/");

      // Track workspace for cleanup
      const token = new URL(dashboardUrl).searchParams.get("token")!;
      const wsRow = await db.workspace.findUniqueOrThrow({
        where: { tokenHash: hashToken(token) },
      });
      tracker.trackWorkspace(wsRow.id);

      // Verify zero sideways scrolling at 375px on signup page
      const homeOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      expect(homeOverflow).toBe(true);

      // Reloading home page does not reveal the secret token again
      await page.reload();
      await expect(page.getByTestId("workspace-created").count()).resolves.toBe(0);

      // Open dashboard and verify zero sideways scrolling at 375px
      await page.goto(dashboardUrl);
      await page.getByText("Friday Crew").waitFor();
      const dashOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      expect(dashOverflow).toBe(true);
    } finally {
      await page.close();
    }
  }, 30_000);

  it("refuses dashboard and API access without a valid token", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(`${server.baseUrl}/dashboard`);
      await page.getByTestId("access-refused").waitFor();

      await page.goto(`${server.baseUrl}/dashboard?token=wrong-token`);
      await page.getByTestId("access-refused").waitFor();

      const apiRes = await fetch(`${server.baseUrl}/api/plans`);
      expect(apiRes.status).toBe(401);
    } finally {
      await page.close();
    }
  }, 20_000);

  it("edits cost and person name on web, persists after reload, and syncs to MCP get_plan_status", async () => {
    const ws = await makeWorkspace(db, tracker, "Web Edit WS");
    const created = await makePlan(db, ws.workspace.id);

    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    try {
      const planUrl = `${server.baseUrl}/dashboard/plans/${created.plan.id}?token=${encodeURIComponent(ws.rawToken)}`;
      await page.goto(planUrl);
      await page.getByTestId("plan-heading").waitFor();

      const detailOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      expect(detailOverflow).toBe(true);

      // Edit title, sharedCost (100000 -> 50000 each + 10000 fixed = 60000), and rename Aarav -> Arjun
      await page.fill("#edit-title", "Updated Turf Night");
      await page.fill("#edit-shared-cost", "100000");
      await page.fill('input[aria-label="Name for Aarav"]', "Arjun");
      await page.click('[data-testid="save-plan-btn"]');

      await page.getByText("Plan saved and group recalculated.").waitFor();
      await page.reload();

      await expect(page.getByTestId("plan-heading").textContent()).resolves.toBe(
        "Updated Turf Night"
      );
      await expect(page.inputValue("#edit-shared-cost")).resolves.toBe("100000");

      // Verify MCP get_plan_status sees the web edit and bumped version
      const mcpStatus = await callMcpGetPlanStatus(ws.rawToken, created.plan.id);
      expect(mcpStatus.plan.title).toBe("Updated Turf Night");
      expect(mcpStatus.plan.sharedCost).toBe(100000);
      expect(mcpStatus.plan.version).toBe(2);
      expect(mcpStatus.costPerHead).toBe(60000);
      expect(mcpStatus.people.map((p) => p.name)).toContain("Arjun");
    } finally {
      await page.close();
    }
  }, 30_000);
});
