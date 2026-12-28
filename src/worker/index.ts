// The background worker. Runs beside the website as its own process and does everything slow: listening to uploads,
// asking the AI, and making videos. Quick jobs have their own lane, so an answer never waits behind a render.
import type { Job } from "@/generated/prisma/client";
import { AiFailed, AiNotConnected } from "@/ai/openrouter";
import { giveBack } from "@/lib/credits";
import { db, parse } from "@/lib/db";
import { env } from "@/lib/env";
import { say } from "@/lib/flow";
import { beat, claim, fail, finish, type JobType, later, me, rescue } from "@/lib/jobs";
import { cleanUp } from "./clean";
import { analyseProject, change, suggest, understandProject } from "./quick";
import { afterRender, makeRender } from "./render";

const QUICK: JobType[] = ["analyse", "understand", "suggest", "change"];
let stopping = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export class Wait extends Error {
  constructor(readonly ms: number) {
    super("wait");
    this.name = "Wait";
  }
}

async function run(job: Job) {
  const t0 = Date.now(),
    pulse = setInterval(() => void beat(job.id).catch(() => {}), 10_000),
    p = parse<{
      later?: boolean;
      again?: boolean;
      videoId?: string;
      request?: string;
      renderId?: string;
      styleId?: string;
      music?: string;
    }>(job.payload, {});
  try {
    if (job.type === "analyse") await analyseProject(job.projectId, p);
    else if (job.type === "understand") await understandProject(job.projectId, p);
    else if (job.type === "suggest") await suggest(job.projectId);
    else if (job.type === "change")
      await change(job.projectId, { videoId: p.videoId!, request: p.request!, music: p.music });
    else if (job.type === "render") await makeRender({ renderId: p.renderId!, styleId: p.styleId });
    await finish(job.id);
    console.log(`[worker] ${job.type} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    if ((e as Error).name === "Wait") {
      await later(job.id, (e as Wait).ms);
      return;
    }
    const err = e as Error,
      final = e instanceof AiNotConnected,
      last = await fail(job, err.message, { final });
    console.error(
      `[worker] ${job.type} failed (try ${job.attempts} of ${job.maxAttempts}): ${err.message}${e instanceof AiFailed || final ? "" : `\n${err.stack ?? ""}`}`,
    );
    if (last) await gaveUp(job, e instanceof AiNotConnected || e instanceof AiFailed ? err.message : null);
  } finally {
    clearInterval(pulse);
  }
}

/** A job is out of tries. Credits go back first, then the person is told in plain words. */
async function gaveUp(job: Job, why: string | null) {
  if (job.type === "render") {
    const { renderId } = parse<{ renderId?: string }>(job.payload, {});
    if (!renderId) return;
    const back = await giveBack(renderId);
    await db.render.updateMany({
      where: { id: renderId, state: { not: "done" } },
      data: {
        state: "failed",
        stage: null,
        finishedAt: new Date(),
        error: `${why ?? "Something went wrong while making this video."}${back ? " Your credits are back." : ""}`,
      },
    });
    await afterRender(job.projectId);
    return;
  }
  const p = await db.project.findUnique({ where: { id: job.projectId } });
  if (!p) return;
  if (job.type === "change") {
    await say(
      db,
      p.id,
      "assistant",
      "text",
      why ?? "I couldn't make that change. Could you try saying it another way?",
    );
    return;
  }
  await db.project.update({
    where: { id: p.id },
    data: { state: "failed", error: why ?? "I couldn't read these files." },
  });
  await say(
    db,
    p.id,
    "assistant",
    "error",
    why ?? "Something went wrong while looking at your files. Please try again.",
    { retry: job.type },
  );
}

async function lane(types: JobType[]) {
  while (!stopping) {
    try {
      const job = await claim(types);
      if (job) {
        await run(job);
        continue;
      }
    } catch (e) {
      console.error("[worker]", e);
      await sleep(1500);
    }
    await sleep(350);
  }
}
async function guard() {
  while (!stopping) {
    try {
      for (const j of await rescue()) await gaveUp(j, null);
    } catch (e) {
      console.error("[worker]", e);
    }
    await sleep(10_000);
  }
}

/** Uploads nobody sent are cleared away once an hour. */
async function broom() {
  for (let n = 0; !stopping; n++) {
    if (n % 360 === 0)
      await cleanUp()
        .then((c) => c && console.log(`[worker] cleared ${c} old upload${c > 1 ? "s" : ""} that were never sent`))
        .catch((e) => console.error("[worker]", e));
    await sleep(10_000);
  }
}

for (const s of ["SIGINT", "SIGTERM"] as const)
  process.on(s, () => {
    stopping = true;
    setTimeout(() => process.exit(0), 300);
  });
process.on("message", (m) => {
  if (m === "stop") {
    stopping = true;
    setTimeout(() => process.exit(0), 300);
  }
});
process.on("unhandledRejection", (e) => console.error("[worker] unhandled", e));

// Anything this machine was in the middle of when it stopped is picked up again straight away.
await db.job.updateMany({
  where: { state: "running", worker: { startsWith: `${me.split(":")[0]}:` } },
  data: { heartbeat: new Date(0) },
});
console.log(
  `[worker] ready. ${env.renderSlots} video${env.renderSlots > 1 ? "s" : ""} at a time. AI ${env.practice ? "replaced by the practice stand-in" : env.openRouterKey ? "connected" : "NOT connected: add OPENROUTER_API_KEY to .env"}.`,
);
await Promise.all([
  lane(QUICK),
  lane(QUICK),
  ...Array.from({ length: env.renderSlots }, () => lane(["render"])),
  guard(),
  broom(),
]);
