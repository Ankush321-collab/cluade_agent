import { chromium, type Browser } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { publishPlan } from "@/services/plans";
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

describe("Phase 5: participant links and live results", () => {
  it("generates unique links on publish, blocks pre-publish access, and refuses answering as someone else", async () => {
    const ws = await makeWorkspace(db, tracker, "Phase 5 WS");
    const created = await makePlan(db, ws.workspace.id, {
      sharedCost: 300000,
      fixedCost: 0,
      people: [
        { name: "Alice", answer: "pending" },
        { name: "Bob", answer: "yes_if", maxCost: 175000, minSize: 2 },
        { name: "Cara", answer: "yes_if", maxCost: 120000 },
      ],
    });

    const people = await db.person.findMany({
      where: { planId: created.plan.id },
      orderBy: { name: "asc" },
    });
    const [alice, bob] = people;

    // Before publish, participant API and page refuse access
    const prePubApi = await fetch(`${server.baseUrl}/api/p/${alice.linkToken}`);
    expect(prePubApi.status).toBe(401);

    // Publish through dashboard UI button
    const page = await browser.newPage();
    try {
      await page.goto(
        `${server.baseUrl}/dashboard/plans/${created.plan.id}?token=${encodeURIComponent(ws.rawToken)}`
      );
      await page.click('[data-testid="publish-plan-btn"]');
      await page
        .getByText("Plan published — personal participant links are ready.")
        .waitFor();

      const linkAlice = await page
        .getByTestId("person-link-Alice")
        .getAttribute("href");
      const linkBob = await page
        .getByTestId("person-link-Bob")
        .getAttribute("href");
      expect(linkAlice).toBeTruthy();
      expect(linkBob).toBeTruthy();
      expect(linkAlice).not.toBe(linkBob);
    } finally {
      await page.close();
    }

    // Participant API redacts everyone else's limits (175000 / minSize 2 / 120000 must NOT appear for Alice)
    const aliceRes = await fetch(`${server.baseUrl}/api/p/${alice.linkToken}`);
    expect(aliceRes.status).toBe(200);
    const aliceJsonText = await aliceRes.text();
    expect(aliceJsonText).not.toContain("175000");
    expect(aliceJsonText).not.toContain("120000");
    const aliceData = JSON.parse(aliceJsonText) as {
      people: Array<{ id: string; name: string; status: string }>;
    };
    for (const p of aliceData.people) {
      expect(Object.keys(p).sort()).toEqual(["id", "name", "status"]);
    }

    // Trying to submit a response claiming another personId is refused
    const spoofRes = await fetch(`${server.baseUrl}/api/p/${alice.linkToken}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        personId: bob.id,
        answer: "no",
      }),
    });
    expect(spoofRes.status).toBe(401);
  }, 30_000);

  it("updates both participant view and organiser dashboard via live polling without reload", async () => {
    const ws = await makeWorkspace(db, tracker, "Live Poll WS");
    const created = await makePlan(db, ws.workspace.id, {
      sharedCost: 300000,
      fixedCost: 0,
      people: [
        { name: "Alice", answer: "yes" },
        { name: "Bob", answer: "yes_if", maxCost: 120000 },
        { name: "Cara", answer: "pending" },
      ],
    });
    await publishPlan(db, ws.workspace.id, created.plan.id);

    const people = await db.person.findMany({
      where: { planId: created.plan.id },
      orderBy: { name: "asc" },
    });
    const cara = people.find((p) => p.name === "Cara")!;

    const dashboardPage = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    const caraPage = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });

    try {
      await dashboardPage.goto(
        `${server.baseUrl}/dashboard/plans/${created.plan.id}?token=${encodeURIComponent(ws.rawToken)}`
      );
      await dashboardPage.getByTestId("group-size").waitFor();
      expect(await dashboardPage.getByTestId("group-size").textContent()).toBe(
        "1 / 3"
      );

      await caraPage.goto(`${server.baseUrl}/p/${cara.linkToken}`);
      await caraPage.getByTestId("privacy-notice").waitFor();
      const caraOverflow = await caraPage.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      expect(caraOverflow).toBe(true);

      // Cara selects "yes_if" with maxCost 120000 (300000/3 = 100000 <= 120000 -> all 3 IN!)
      await caraPage.click('[data-testid="answer-yes_if"]');
      await caraPage.fill("#max-cost-input", "120000");
      await caraPage.click('[data-testid="submit-response-btn"]');
      await caraPage.getByText("Response saved.").waitFor();
      await expect(
        caraPage.getByTestId("viewer-status").textContent()
      ).resolves.toBe("in");

      // Dashboard updates without reload via POLL_INTERVAL_MS
      await dashboardPage
        .locator('[data-testid="group-size"]', { hasText: "3 / 3" })
        .waitFor({ timeout: 10_000 });

      // Now Cara lowers maxCost to 90000 (100000 > 90000 -> Cara OUT, Bob drops too -> 1 / 3)
      await caraPage.fill("#max-cost-input", "90000");
      await caraPage.click('[data-testid="submit-response-btn"]');
      await caraPage
        .locator('[data-testid="viewer-status"]', { hasText: "out" })
        .waitFor({ timeout: 5_000 });

      await dashboardPage
        .locator('[data-testid="group-size"]', { hasText: "1 / 3" })
        .waitFor({ timeout: 10_000 });
    } finally {
      await caraPage.close();
      await dashboardPage.close();
    }
  }, 35_000);
});
