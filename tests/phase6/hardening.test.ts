import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { hashToken } from "@/services/auth";
import { RateLimitError } from "@/services/errors";
import { handleMcpHttpRequest } from "@/services/mcp";
import { enforceRateLimit, resetRateLimiter } from "@/services/rateLimit";
import { createTestDbClient, TestTracker } from "../factories";
import { startTestAppServer, type StartedTestServer } from "../playwright-server";

const db = createTestDbClient();
const tracker = new TestTracker();
const env = getEnv();
let server: StartedTestServer;
let browser: Browser;

beforeAll(async () => {
  server = await startTestAppServer();
  browser = await chromium.launch({ headless: true });
}, 35_000);

afterEach(async () => {
  resetRateLimiter();
  await tracker.cleanup(db);
});

afterAll(async () => {
  await browser?.close();
  await server?.close();
  await db.$disconnect();
});

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "generated" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

async function callMcpTool(
  token: string,
  name: string,
  args: Record<string, unknown>
) {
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
      params: { name, arguments: args },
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
  return JSON.parse(result.content[0]!.text) as Record<string, unknown>;
}

describe("Phase 6: hardening, security, and full E2E", () => {
  it("enforces RATE_LIMIT_PER_MINUTE on unit and HTTP endpoints", async () => {
    const mockReq = new Request(`${server.baseUrl}/api/workspaces`, {
      headers: { "x-forwarded-for": "203.0.113.9" },
    });

    for (let i = 0; i < env.RATE_LIMIT_PER_MINUTE; i++) {
      enforceRateLimit(mockReq, "unit-bucket", env.RATE_LIMIT_PER_MINUTE, 1_000_000);
    }
    expect(() =>
      enforceRateLimit(mockReq, "unit-bucket", env.RATE_LIMIT_PER_MINUTE, 1_000_500)
    ).toThrowError(RateLimitError);

    // Also verify HTTP 429 on live endpoint when exceeding RATE_LIMIT_PER_MINUTE
    const clientIp = "198.51.100.77";
    let got429 = false;
    for (let i = 0; i <= env.RATE_LIMIT_PER_MINUTE; i++) {
      const res = await fetch(`${server.baseUrl}/api/plans`, {
        headers: {
          "x-forwarded-for": clientIp,
          Authorization: "Bearer invalid-token",
        },
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  }, 20_000);

  it("treats script tags and SQL payloads in names as plain text", async () => {
    const xssTitle = `<script>window.__pakkaXss = true;</script> Picnic`;
    const sqlWorkspaceName = `Team'; DROP TABLE workspace; --`;
    const xssGuestName = `<img src=x onerror="window.__pakkaXss=true">`;

    const page = await browser.newPage();
    try {
      await page.goto(server.baseUrl);
      await page.fill("#workspace-name", sqlWorkspaceName);
      await page.click('button[type="submit"]');
      await page.getByTestId("dashboard-url").waitFor();

      const dashboardUrl =
        (await page.getByTestId("dashboard-url").textContent()) ?? "";
      const token = new URL(dashboardUrl).searchParams.get("token")!;
      const wsRow = await db.workspace.findUniqueOrThrow({
        where: { tokenHash: hashToken(token) },
      });
      tracker.trackWorkspace(wsRow.id);

      await page.goto(dashboardUrl);
      await page.fill("#plan-title", xssTitle);
      await page.fill("#plan-starts", "2026-12-20T18:00");
      await page.fill("#plan-closes", "2026-12-19T18:00");
      await page.fill("#plan-tz", "Asia/Kolkata");
      await page.fill("#plan-currency", "INR");
      await page.fill("#plan-shared-cost", "10000");
      await page.fill("#plan-fixed-cost", "0");
      await page.fill("#plan-people", xssGuestName);
      await page.click('[data-testid="create-plan-form"] button[type="submit"]');

      await page.getByText(xssTitle).waitFor();

      const executed = await page.evaluate(
        () => (window as unknown as { __pakkaXss?: boolean }).__pakkaXss
      );
      expect(executed).toBeUndefined();

      // Workspace table is intact
      const count = await db.workspace.count({ where: { id: wsRow.id } });
      expect(count).toBe(1);
    } finally {
      await page.close();
    }
  }, 30_000);

  it("contains no AI SDKs, hardcoded AI keys, or console token leaks", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8")
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    const allDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ];
    const forbiddenDeps = [
      "openai",
      "@anthropic-ai/sdk",
      "@google/generative-ai",
      "@google/genai",
      "ai",
      "langchain",
    ];
    for (const dep of forbiddenDeps) {
      expect(allDeps).not.toContain(dep);
    }

    const srcFiles = walkSourceFiles(path.resolve(process.cwd(), "src"));
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/sk-[A-Za-z0-9]{16,}/);
      expect(content).not.toMatch(/AIza[0-9A-Za-z\-_]{20,}/);
      expect(content).not.toMatch(/ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY/);
      expect(content).not.toMatch(/console\.log\s*\(/);
    }
  });

  it("passes full browser + MCP flow: create, edit, publish, respond, simulate, and fix", async () => {
    const organiserPage = await browser.newPage();
    const participantPage = await browser.newPage();

    try {
      // 1. Create workspace in browser
      await organiserPage.goto(server.baseUrl);
      await organiserPage.fill("#workspace-name", "E2E Planners");
      await organiserPage.click('button[type="submit"]');
      await organiserPage.getByTestId("dashboard-url").waitFor();

      const dashboardUrl =
        (await organiserPage.getByTestId("dashboard-url").textContent()) ?? "";
      const token = new URL(dashboardUrl).searchParams.get("token")!;
      const wsRow = await db.workspace.findUniqueOrThrow({
        where: { tokenHash: hashToken(token) },
      });
      tracker.trackWorkspace(wsRow.id);

      // 2. Create plan via dashboard UI (sharedCost = 400000, 3 people)
      await organiserPage.goto(dashboardUrl);
      await organiserPage.fill("#plan-title", "Houseboat Weekend");
      await organiserPage.fill("#plan-starts", "2026-12-24T12:00");
      await organiserPage.fill("#plan-closes", "2026-12-23T12:00");
      await organiserPage.fill("#plan-tz", "Asia/Kolkata");
      await organiserPage.fill("#plan-currency", "INR");
      await organiserPage.fill("#plan-shared-cost", "400000");
      await organiserPage.fill("#plan-fixed-cost", "0");
      await organiserPage.fill("#plan-people", "Aarav, Bhavna, Chirag");
      await organiserPage.click(
        '[data-testid="create-plan-form"] button[type="submit"]'
      );

      await organiserPage.getByText("Houseboat Weekend").click();
      await organiserPage.getByTestId("plan-heading").waitFor();

      const planId = new URL(organiserPage.url()).pathname.split("/").pop()!;

      // 3. Edit title in web UI and reload
      await organiserPage.fill("#edit-title", "Houseboat Retreat");
      await organiserPage.click('[data-testid="save-plan-btn"]');
      await organiserPage.getByText("Plan saved and group recalculated.").waitFor();
      await organiserPage.reload();
      await expect(
        organiserPage.getByTestId("plan-heading").textContent()
      ).resolves.toBe("Houseboat Retreat");

      // 4. Publish and get participant links
      await organiserPage.click('[data-testid="publish-plan-btn"]');
      await organiserPage
        .getByText("Plan published — personal participant links are ready.")
        .waitFor();

      const linkAarav = await organiserPage
        .getByTestId("person-link-Aarav")
        .getAttribute("href");
      const linkBhavna = await organiserPage
        .getByTestId("person-link-Bhavna")
        .getAttribute("href");
      const linkChirag = await organiserPage
        .getByTestId("person-link-Chirag")
        .getAttribute("href");

      // 5. Participants respond in browser:
      // Aarav = Yes
      await participantPage.goto(linkAarav!);
      await participantPage.click('[data-testid="answer-yes"]');
      await participantPage.click('[data-testid="submit-response-btn"]');
      await participantPage.getByText("Response saved.").waitFor();

      // Bhavna = Yes, if maxCost 150000
      await participantPage.goto(linkBhavna!);
      await participantPage.click('[data-testid="answer-yes_if"]');
      await participantPage.fill("#max-cost-input", "150000");
      await participantPage.click('[data-testid="submit-response-btn"]');
      await participantPage.getByText("Response saved.").waitFor();

      // Chirag = Yes, if maxCost 120000 (400000 / 3 = 133334 > 120000 -> Chirag OUT, then 400000 / 2 = 200000 > 150000 -> Bhavna OUT!)
      await participantPage.goto(linkChirag!);
      await participantPage.click('[data-testid="answer-yes_if"]');
      await participantPage.fill("#max-cost-input", "120000");
      await participantPage.click('[data-testid="submit-response-btn"]');
      await participantPage
        .locator('[data-testid="viewer-status"]', { hasText: "out" })
        .waitFor();

      await organiserPage
        .locator('[data-testid="group-size"]', { hasText: "1 / 3" })
        .waitFor({ timeout: 10_000 });

      // 6. Claude flow: get_plan_status -> simulate_change (try sharedCost 360000 without saving) -> update_plan
      const status = (await callMcpTool(token, "get_plan_status", {
        planId,
      })) as { plan: { version: number }; groupSize: number };
      expect(status.groupSize).toBe(1);

      const sim = (await callMcpTool(token, "simulate_change", {
        planId,
        sharedCost: 360000,
      })) as { simulated: { groupSize: number; costPerHead: number } };
      expect(sim.simulated.groupSize).toBe(3);
      expect(sim.simulated.costPerHead).toBe(120000);

      // Still 1/3 before update_plan
      const stillBeforeSave = (await callMcpTool(token, "get_plan_status", {
        planId,
      })) as { groupSize: number };
      expect(stillBeforeSave.groupSize).toBe(1);

      // Now Claude applies update_plan with expectedVersion
      await callMcpTool(token, "update_plan", {
        planId,
        expectedVersion: status.plan.version,
        sharedCost: 360000,
      });

      // 7. Live polling updates both dashboard and Chirag's participant page to 3/3 IN without reload
      await organiserPage
        .locator('[data-testid="group-size"]', { hasText: "3 / 3" })
        .waitFor({ timeout: 10_000 });
      await participantPage
        .locator('[data-testid="viewer-status"]', { hasText: "in" })
        .waitFor({ timeout: 10_000 });
    } finally {
      await participantPage.close();
      await organiserPage.close();
    }
  }, 45_000);
});
