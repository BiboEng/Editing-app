// SQLite for a website and a worker that share one file.
//
// The stock adapter sends everything through one connection and opens transactions without the write lock. That has two
// faults: a write by the other process in the middle of a transaction makes it fail at once, and a query from someone
// else can slip into an open transaction and disappear when it is rolled back. Here reads have their own connection,
// writes wait in line, and a transaction holds the lock from its first moment.
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import type { SqlDriverAdapter, SqlDriverAdapterFactory, SqlQuery, Transaction } from "@prisma/driver-adapter-utils";

const PATIENCE = 15_000,
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isBusy = (e: unknown) =>
  (e as { cause?: { kind?: string } })?.cause?.kind === "SocketTimeout" ||
  /SQLITE_BUSY|database is locked/.test(String((e as Error)?.message));

/** Another process is writing: try again for a while, without holding up the rest of this one. */
async function patiently<T>(fn: () => Promise<T>): Promise<T> {
  for (const until = Date.now() + PATIENCE; ;) {
    try {
      return await fn();
    } catch (e) {
      if (!isBusy(e) || Date.now() > until) throw e;
      await sleep(15 + Math.random() * 25);
    }
  }
}

/** One at a time, in the order they came. */
class Line {
  private last: Promise<void> = Promise.resolve();
  async enter(): Promise<() => void> {
    let leave!: () => void;
    const mine = new Promise<void>((r) => {
        leave = r;
      }),
      before = this.last;
    this.last = before.then(() => mine);
    await before;
    return leave;
  }
  async run<T>(fn: () => Promise<T>): Promise<T> {
    const leave = await this.enter();
    try {
      return await fn();
    } finally {
      leave();
    }
  }
}

export class SharedSqlite implements SqlDriverAdapterFactory {
  readonly provider = "sqlite" as const;
  readonly adapterName = "shared-sqlite";
  constructor(private readonly file: string) {}
  async connect(): Promise<SqlDriverAdapter> {
    const open = () =>
        new PrismaBetterSqlite3({ url: `file:${this.file}`, timeout: 60 }).connect() as Promise<SqlDriverAdapter>,
      write = await open(),
      line = new Line();
    await patiently(async () =>
      write.executeScript("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;"),
    );
    const read = await open();
    await read.executeScript("PRAGMA query_only=ON;");
    const begin = async (): Promise<Transaction> => {
      const leave = await line.enter();
      try {
        await patiently(async () => write.executeScript("BEGIN IMMEDIATE"));
      } catch (e) {
        leave();
        throw e;
      }
      const say = async (sql: string) => {
        await write.executeScript(sql);
      };
      // Prisma sends COMMIT and ROLLBACK itself, then calls these to say it is finished.
      return {
        provider: "sqlite",
        adapterName: this.adapterName,
        options: { usePhantomQuery: false },
        queryRaw: (q) => write.queryRaw(q),
        executeRaw: (q) => write.executeRaw(q),
        commit: async () => leave(),
        rollback: async () => leave(),
        createSavepoint: (n) => say(`SAVEPOINT ${n}`),
        rollbackToSavepoint: (n) => say(`ROLLBACK TO ${n}`),
        releaseSavepoint: (n) => say(`RELEASE SAVEPOINT ${n}`),
      };
    };
    return {
      provider: "sqlite",
      adapterName: this.adapterName,
      queryRaw: (q: SqlQuery) =>
        /^\s*SELECT\b/i.test(q.sql)
          ? patiently(async () => read.queryRaw(q))
          : line.run(() => patiently(async () => write.queryRaw(q))),
      executeRaw: (q: SqlQuery) => line.run(() => patiently(async () => write.executeRaw(q))),
      executeScript: (s: string) => line.run(() => patiently(async () => write.executeScript(s))),
      startTransaction: begin,
      dispose: async () => {
        await read.dispose();
        await write.dispose();
      },
    };
  }
}
