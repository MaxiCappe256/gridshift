import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const runtime = globalThis as typeof globalThis & { gridshiftDb?: PrismaClient };

export function getDb() {
  if (runtime.gridshiftDb) return runtime.gridshiftDb;

  const connectionString = process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing PostgreSQL connection URL");

  const adapter = new PrismaPg({ connectionString, max: 3, connectionTimeoutMillis: 5000 });
  runtime.gridshiftDb = new PrismaClient({ adapter });
  return runtime.gridshiftDb;
}
