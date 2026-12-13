import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/config/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaUrl?: string;
};

/**
 * Creates a Prisma client bound to the supplied PostgreSQL connection string.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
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
