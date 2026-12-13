import { getDb } from "@/db/client";
import { handleApiError } from "@/services/http";
import { handleMcpHttpRequest } from "@/services/mcp";
import { enforceRateLimit } from "@/services/rateLimit";

async function dispatchMcp(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "mcp");
    const { token } = await context.params;
    return await handleMcpHttpRequest(request, token, getDb());
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return dispatchMcp(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return dispatchMcp(request, context);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  return dispatchMcp(request, context);
}
