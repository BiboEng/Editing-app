import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";
import { SharedSqlite } from "./sqlite";

const keep = globalThis as unknown as { __db?: PrismaClient };
function open() {
  const file = resolve(env.databaseUrl.replace(/^file:/, ""));
  mkdirSync(dirname(file), { recursive: true });
  // Never keep one of these transactions open while waiting for something slow: everyone else's writes wait behind it.
  const db = new PrismaClient({
    adapter: new SharedSqlite(file),
    transactionOptions: { maxWait: 20_000, timeout: 20_000 },
  });
  return db;
}
export const db = (keep.__db ??= open());
export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
export const parse = <T>(s: string | null | undefined, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};
