import { getDb } from "@/db/client";
import { createWorkspace } from "@/services/auth";
import { handleApiError, readJsonBody } from "@/services/http";

/**
 * Creates a new workspace and returns its single-display dashboard and MCP URLs.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJsonBody(request);
    const result = await createWorkspace(getDb(), {
      name: typeof body.name === "string" ? body.name : "",
    });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
