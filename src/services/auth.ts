import crypto from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/config/env";
import { UnauthorizedError } from "@/services/errors";
import { validateText } from "@/services/validation";

/**
 * Generates a cryptographically random URL-safe token using TOKEN_BYTES.
 */
export function generateRandomToken(byteLength = getEnv().TOKEN_BYTES): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

/**
 * Computes a SHA-256 hex digest of a raw secret token.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Builds the organiser dashboard URL and MCP endpoint URL from APP_BASE_URL.
 */
export function buildWorkspaceUrls(
  rawToken: string,
  baseUrl = getEnv().APP_BASE_URL
): { dashboardUrl: string; mcpUrl: string } {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return {
    dashboardUrl: `${normalizedBase}/dashboard?token=${encodeURIComponent(rawToken)}`,
    mcpUrl: `${normalizedBase}/api/mcp/${encodeURIComponent(rawToken)}`,
  };
}

export interface CreateWorkspaceResult {
  workspace: {
    id: string;
    name: string;
    createdAt: Date;
  };
  rawToken: string;
  dashboardUrl: string;
  mcpUrl: string;
}

/**
 * Creates a new workspace and returns its single-display raw token and URLs.
 */
export async function createWorkspace(
  db: PrismaClient,
  input: { name: string }
): Promise<CreateWorkspaceResult> {
  const name = validateText(input.name, "Workspace name");
  const rawToken = generateRandomToken();
  const tokenHash = hashToken(rawToken);

  const workspace = await db.workspace.create({
    data: {
      name,
      tokenHash,
    },
    select: {
      id: true,
      name: true,
      createdAt: true,
    },
  });

  const { dashboardUrl, mcpUrl } = buildWorkspaceUrls(rawToken);
  return {
    workspace,
    rawToken,
    dashboardUrl,
    mcpUrl,
  };
}

/**
 * Authenticates a workspace by its raw token, refusing missing or unknown tokens.
 */
export async function authenticateWorkspace(
  db: PrismaClient,
  rawToken: string | null | undefined
): Promise<{ id: string; name: string }> {
  if (!rawToken || !rawToken.trim()) {
    throw new UnauthorizedError("Access refused: missing workspace token");
  }
  const tokenHash = hashToken(rawToken.trim());
  const workspace = await db.workspace.findUnique({
    where: { tokenHash },
    select: { id: true, name: true },
  });
  if (!workspace) {
    throw new UnauthorizedError("Access refused: invalid workspace token");
  }
  return workspace;
}
