import { getDb } from "@/db/client";
import { handleMcpHttpRequest } from "@/services/mcp";

async function dispatchMcp(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  const { token } = await context.params;
  return handleMcpHttpRequest(request, token, getDb());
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
