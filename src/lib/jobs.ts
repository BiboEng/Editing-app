// The job queue: rows in the database, claimed by the worker. Survives restarts, and a job whose worker died is picked up again.
import { hostname } from "node:os";
import type { Job } from "@/generated/prisma/client";
import type { Tx } from "./db";
import { db } from "./db";

export type JobType = "analyse" | "understand" | "suggest" | "change" | "render";
const DEAD_AFTER = 45_000;
export const me = `${hostname()}:${process.pid}`;

export const enqueue = (
  tx: Tx | typeof db,
  projectId: string,
  type: JobType,
  payload: object = {},
  o: { max?: number; delay?: number } = {},
) =>
  tx.job.create({
    data: {
      projectId,
      type,
      payload: JSON.stringify(payload),
      maxAttempts: o.max ?? 2,
      runAfter: new Date(Date.now() + (o.delay ?? 0)),
    },
  });

/** Take the oldest waiting job of these types. One statement, so two workers can never take the same one. */
export async function claim(types: JobType[]): Promise<Job | null> {
  const now = new Date(),
    next = await db.job.findFirst({
      where: { state: "queued", type: { in: types }, runAfter: { lte: now } },
      orderBy: [{ createdAt: "asc" }],
      select: { id: true },
    });
  if (!next) return null;
  const got = await db.job.updateMany({
    where: { id: next.id, state: "queued" },
    data: { state: "running", worker: me, heartbeat: now, attempts: { increment: 1 } },
  });
  return got.count ? db.job.findUnique({ where: { id: next.id } }) : null;
}
export const beat = (id: string) =>
  db.job.updateMany({ where: { id, worker: me, state: "running" }, data: { heartbeat: new Date() } });
export const finish = (id: string) =>
  db.job.update({ where: { id }, data: { state: "done", finishedAt: new Date(), error: null } });
/** Put a job back for later without using up one of its attempts. */
export const later = (id: string, ms: number) =>
  db.job.update({
    where: { id },
    data: { state: "queued", runAfter: new Date(Date.now() + ms), attempts: { decrement: 1 }, worker: null },
  });
/** True when this was the last try. */
export async function fail(job: Job, error: string, o: { final?: boolean } = {}) {
  const last = o.final || job.attempts >= job.maxAttempts;
  await db.job.update({
    where: { id: job.id },
    data: last
      ? { state: "failed", error: error.slice(0, 1000), finishedAt: new Date() }
      : {
          state: "queued",
          error: error.slice(0, 1000),
          worker: null,
          runAfter: new Date(Date.now() + 3000 * job.attempts),
        },
  });
  return last;
}
/** Jobs whose worker stopped answering. Returns the ones that are out of tries, so their credits can be returned. */
export async function rescue(): Promise<Job[]> {
  const dead = await db.job.findMany({
      where: { state: "running", heartbeat: { lt: new Date(Date.now() - DEAD_AFTER) } },
    }),
    out: Job[] = [];
  for (const j of dead) if (await fail(j, "The worker stopped while making this.")) out.push(j);
  return out;
}
