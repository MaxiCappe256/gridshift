import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readdir, readFile } from "node:fs/promises";
import { after, before } from "node:test";
import { getDb } from "@/lib/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

// Each test file runs in its own process. Never fall back to ambient URLs.
export function setupTestDatabase(seed: () => Promise<void>) {
  const database = new PGlite();
  const server = new PGLiteSocketServer({ db: database, host: "127.0.0.1", port: 0 });
  delete process.env.DATABASE_URL;
  delete process.env.DATABASE_URL_POOLED;

  before(async () => {
    const folder = new URL("../prisma/migrations/", import.meta.url);
    const entries = await readdir(folder, { withFileTypes: true });
    for (const name of entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
      await database.exec(await readFile(new URL(name + "/migration.sql", folder), "utf8"));
    }
    await server.start();
    process.env.DATABASE_URL_POOLED = "postgresql://postgres@" + server.getServerConn() + "/postgres";
    // PGlite multiplexes requests onto a single PostgreSQL session.
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL_POOLED, max: 1 });
    Object.assign(globalThis, { gridshiftDb: new PrismaClient({ adapter }) });
    await seed();
  });

  after(async () => {
    if (process.env.DATABASE_URL_POOLED) {
      await getDb().$disconnect();
      await server.stop();
    }
    await database.close();
  });

  return database;
}
