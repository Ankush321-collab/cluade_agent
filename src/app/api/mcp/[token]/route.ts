import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { checkDatabaseHealth } from "@/db/client";

function createPhase0McpHandler() {
  return createMcpHandler(
    (server) => {
      server.registerTool(
        "ping",
        {
          title: "Ping PakkaPlan",
          description:
            "Temporary Phase 0 connectivity check for the PakkaPlan MCP server.",
          inputSchema: z.object({
            message: z.string().optional(),
          }),
        },
        async ({ message }) => {
          getEnv();
          await checkDatabaseHealth();
          return {
            content: [
              {
                type: "text",
                text: message
                  ? `pong: ${message}`
                  : "pong: PakkaPlan MCP server and database are healthy",
              },
            ],
          };
        }
      );
    },
    {
      serverInfo: {
        name: "pakkaplan",
        version: "0.1.0",
      },
      telemetry: false,
    }
  );
}

async function handleMcpRequest(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  const { token } = await context.params;
  if (!token || !token.trim()) {
    return Response.json({ error: "Missing MCP token" }, { status: 401 });
  }
  const handler = createPhase0McpHandler();
  return handler(request);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return handleMcpRequest(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return handleMcpRequest(request, context);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return handleMcpRequest(request, context);
}
