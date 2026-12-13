import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { handleMcpHttpRequest } from "@/services/mcp";
import { createTestDbClient, makeWorkspace, TestTracker } from "../factories";

const db = createTestDbClient();
const tracker = new TestTracker();

afterEach(async () => {
  await tracker.cleanup(db);
});

afterAll(async () => {
  await db.$disconnect();
});

async function parseMcpResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    return JSON.parse(dataLines[dataLines.length - 1]);
  }
  return JSON.parse(text);
}

async function sendMcpRpc(token: string, payload: unknown) {
  const { APP_BASE_URL } = getEnv();
  const request = new Request(`${APP_BASE_URL}/api/mcp/${token}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });

  const response = await handleMcpHttpRequest(request, token, db);
  const body = (await parseMcpResponse(response)) as Record<string, unknown>;
  return { status: response.status, body };
}

describe("Phase 0: Streamable HTTP MCP connectivity", () => {
  it("completes initialize, tools/list, and a basic tool call", async () => {
    const ws = await makeWorkspace(db, tracker, "Phase 0 Smoke");

    const initRes = await sendMcpRpc(ws.rawToken, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "vitest-mcp-client", version: "1.0.0" },
      },
    });
    expect(initRes.status).toBe(200);
    expect(initRes.body.error).toBeUndefined();

    const listRes = await sendMcpRpc(ws.rawToken, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });
    expect(listRes.status).toBe(200);
    const toolsResult = listRes.body.result as {
      tools: Array<{ name: string }>;
    };
    expect(toolsResult.tools.length).toBeGreaterThan(0);

    const callRes = await sendMcpRpc(ws.rawToken, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_plans", arguments: {} },
    });
    expect(callRes.status).toBe(200);
    const callResult = callRes.body.result as {
      content: Array<{ type: string; text: string }>;
    };
    expect(callResult.content[0]?.text).toContain("Phase 0 Smoke");
  });
});
