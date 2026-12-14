import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Generation must work during dependency installation without a database.
  datasource: { url: process.env.DATABASE_URL },
});
