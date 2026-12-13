import { neonConfig } from "@neondatabase/serverless";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import ws from "ws";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/config/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaUrl?: string;
};

function isNeonHost(connectionString: string): boolean {
  try {
    const url = new URL(connectionString);
    return url.hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

/**
 * Creates a Prisma client bound to the supplied PostgreSQL connection string.
 * Uses Neon's serverless WebSocket adapter for *.neon.tech endpoints (port 443)
 * and standard node-postgres for local or direct Postgres connections.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  if (isNeonHost(connectionString)) {
    neonConfig.webSocketConstructor = ws;
    const adapter = new PrismaNeon({ connectionString });
    return new PrismaClient({ adapter });
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

/**
 * Returns the shared application Prisma client configured from DATABASE_URL.
 */
export function getDb(): PrismaClient {
  const { DATABASE_URL } = getEnv();
  if (!globalForPrisma.prisma || globalForPrisma.prismaUrl !== DATABASE_URL) {
    globalForPrisma.prisma = createPrismaClient(DATABASE_URL);
    globalForPrisma.prismaUrl = DATABASE_URL;
  }
  return globalForPrisma.prisma;
}

/**
 * Executes a lightweight query to verify database connectivity.
 */
export async function checkDatabaseHealth(
  client: PrismaClient = getDb()
): Promise<{ ok: true }> {
  await client.$queryRaw`SELECT 1`;
  return { ok: true };
}
