import { NextRequest } from "next/server";
import { getEnv } from "@/config/env";
import { checkDatabaseHealth } from "@/db/client";

/**
 * Database and configuration health check endpoint.
 */
export async function GET(request: NextRequest): Promise<Response> {
  void request.nextUrl;
  try {
    getEnv();
    await checkDatabaseHealth();
    return Response.json({ ok: true, database: "connected" }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error && error.message.startsWith("Invalid environment")
        ? error.message
        : "Database health check failed";
    return Response.json({ ok: false, error: message }, { status: 503 });
  }
}
