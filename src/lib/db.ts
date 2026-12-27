import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const keep = globalThis as unknown as { __db?: PrismaClient };
function open() {
  const file = resolve(env.databaseUrl.replace(/^file:/, "")); mkdirSync(dirname(file), { recursive: true });
  // The site and the worker share this file, so a busy moment waits instead of failing.
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${file}`, timeout: 15_000 }), transactionOptions: { maxWait: 15_000, timeout: 20_000 } });
  void db.$queryRawUnsafe("PRAGMA journal_mode=WAL").catch(() => {});
  return db;
}
export const db = (keep.__db ??= open());
export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
export const parse = <T>(s: string | null | undefined, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };
