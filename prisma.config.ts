import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile();
} catch {
  /* no .env yet: the defaults below are used */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL || "file:./data/app.db" },
});
