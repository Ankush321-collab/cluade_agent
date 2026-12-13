import { getDb } from "@/db/client";
import { authenticateWorkspace } from "@/services/auth";
import {
  extractWorkspaceToken,
  handleApiError,
  readJsonBody,
} from "@/services/http";
import { createPlan, listPlans, type CreatePlanInput } from "@/services/plans";
import { enforceRateLimit } from "@/services/rateLimit";

export async function GET(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, "plans:list");
    const db = getDb();
    const workspace = await authenticateWorkspace(
      db,
      extractWorkspaceToken(request)
    );
    const plans = await listPlans(db, workspace.id);
    return Response.json({ workspace, plans }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    enforceRateLimit(request, "plans:create");
    const db = getDb();
    const workspace = await authenticateWorkspace(
      db,
      extractWorkspaceToken(request)
    );
    const body = await readJsonBody(request);
    const created = await createPlan(
      db,
      workspace.id,
      body as unknown as CreatePlanInput
    );
    return Response.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
