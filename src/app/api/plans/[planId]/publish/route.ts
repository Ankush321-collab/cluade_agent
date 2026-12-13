import { getDb } from "@/db/client";
import { authenticateWorkspace } from "@/services/auth";
import { extractWorkspaceToken, handleApiError } from "@/services/http";
import { publishPlan } from "@/services/plans";
import { enforceRateLimit } from "@/services/rateLimit";

export async function POST(
  request: Request,
  context: { params: Promise<{ planId: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "plans:publish");
    const db = getDb();
    const workspace = await authenticateWorkspace(
      db,
      extractWorkspaceToken(request)
    );
    const { planId } = await context.params;
    const published = await publishPlan(db, workspace.id, planId);
    return Response.json(published, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
