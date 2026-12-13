import { getDb } from "@/db/client";
import { authenticateWorkspace } from "@/services/auth";
import {
  extractWorkspaceToken,
  handleApiError,
  readJsonBody,
} from "@/services/http";
import {
  getPlanStatus,
  updatePlan,
  type PlanUpdateChanges,
} from "@/services/plans";
import { enforceRateLimit } from "@/services/rateLimit";

export async function GET(
  request: Request,
  context: { params: Promise<{ planId: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "plans:get");
    const db = getDb();
    const workspace = await authenticateWorkspace(
      db,
      extractWorkspaceToken(request)
    );
    const { planId } = await context.params;
    const status = await getPlanStatus(db, workspace.id, planId);
    return Response.json(status, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ planId: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "plans:update");
    const db = getDb();
    const workspace = await authenticateWorkspace(
      db,
      extractWorkspaceToken(request)
    );
    const { planId } = await context.params;
    const body = await readJsonBody(request);
    const expectedVersion = body.expectedVersion as number;
    const changes = { ...body };
    delete changes.expectedVersion;

    const updated = await updatePlan(
      db,
      workspace.id,
      planId,
      expectedVersion,
      changes as unknown as PlanUpdateChanges
    );
    return Response.json(updated, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
