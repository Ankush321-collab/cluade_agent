import { ServiceError, ValidationError } from "@/services/errors";

/**
 * Extracts a workspace token from Authorization Bearer, x-workspace-token header, or ?token=.
 */
export function extractWorkspaceToken(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  const headerToken = request.headers.get("x-workspace-token");
  if (headerToken?.trim()) {
    return headerToken.trim();
  }

  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token");
  if (queryToken?.trim()) {
    return queryToken.trim();
  }

  return null;
}

/**
 * Safely parses a JSON request body.
 */
export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ValidationError("Request body must be a JSON object");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ValidationError("Invalid JSON request body");
  }
}

/**
 * Converts service and validation errors into safe HTTP JSON responses.
 */
export function handleApiError(error: unknown): Response {
  if (error instanceof ServiceError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }
  return Response.json(
    { error: "Internal server error", code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
