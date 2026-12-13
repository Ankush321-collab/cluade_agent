import { getDb } from "@/db/client";
import type { AnswerValue } from "@/domain/statuses";
import { UnauthorizedError } from "@/services/errors";
import { handleApiError, readJsonBody } from "@/services/http";
import { enforceRateLimit } from "@/services/rateLimit";
import {
  getParticipantViewByToken,
  submitResponseByToken,
} from "@/services/responses";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "participant:get");
    const { token } = await context.params;
    const view = await getParticipantViewByToken(getDb(), token);
    return Response.json(view, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  try {
    enforceRateLimit(request, "participant:submit");
    const { token } = await context.params;
    const db = getDb();
    const body = await readJsonBody(request);

    if (typeof body.personId === "string" && body.personId.trim()) {
      const current = await getParticipantViewByToken(db, token);
      if (body.personId.trim() !== current.viewer.id) {
        throw new UnauthorizedError(
          "Access refused: cannot submit a response as someone else"
        );
      }
    }

    const updated = await submitResponseByToken(db, token, {
      answer: body.answer as AnswerValue,
      maxCost:
        body.maxCost === undefined ? undefined : (body.maxCost as number | null),
      minSize:
        body.minSize === undefined ? undefined : (body.minSize as number | null),
      requiredPersonIds: Array.isArray(body.requiredPersonIds)
        ? (body.requiredPersonIds as string[])
        : [],
    });

    return Response.json(updated, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
