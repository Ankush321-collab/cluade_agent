import { describe, expect, it } from "vitest";
import { getEnv } from "@/config/env";
import { POST as mcpPost } from "@/app/api/mcp/[token]/route";

async function parseMcpResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();
  if (contentType.includes("text/event-stream")) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const lastPayload = dataLines[dataLines.length - 1];
    return JSON.parse(lastPayload);
  }
  return JSON.parse(text);
}

async function sendMcpRpc(payload: unknown): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const { APP_BASE_URL } = getEnv();
  const request = new Request(`${APP_BASE_URL}/api/mcp/phase0-test`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(payload),
  });

  const response = await mcpPost(request, {
    params: Promise.resolve({ token: "phase0-test" }),
  });

  const body = (await parseMcpResponse(response)) as Record<string, unknown>;
  return { status: response.status, body };
}

describe("Phase 0: MCP ping endpoint", () => {
  it("lists and calls the temporary ping tool via Streamable HTTP", async () => {
    const initRes = await sendMcpRpc({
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

    const listRes = await sendMcpRpc({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });
    expect(listRes.status).toBe(200);
    const toolsResult = listRes.body.result as {
      tools: Array<{ name: string }>;
    };
    expect(toolsResult.tools.some((tool) => tool.name === "ping")).toBe(true);

    const callRes = await sendMcpRpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "ping",
        arguments: { message: "hello-pakkaplan" },
      },
    });
    expect(callRes.status).toBe(200);
    const callResult = callRes.body.result as {
      content: Array<{ type: string; text: string }>;
    };
    expect(callResult.content[0]?.text).toContain("pong: hello-pakkaplan");
  });
});
