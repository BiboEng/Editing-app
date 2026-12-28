import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Brief, emptyBrief, MAX_QUESTIONS } from "@/ai/brief";
import type { PlanContext } from "@/ai/draft";
import { AiNotConnected } from "@/ai/openrouter";
import { changePlan } from "@/ai/planner";
import { suggestStyles, understand, watch } from "@/ai/understand";
import { analyse } from "@/engine/analyse";
import { ffmpeg, readPcm, SAFE_INPUT } from "@/engine/ff";
import type { EditPlan } from "@/engine/plan";
import { probe } from "@/engine/probe";
import type { Asset } from "@/generated/prisma/client";
import { hold, NotEnoughCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import {
  briefOf,
  changesSoFar,
  nextChangeCost,
  nextStep,
  notes,
  offerStyles,
  planContext,
  roundAssets,
  say,
  type Stored,
  stylesFor,
} from "@/lib/flow";
import { enqueue } from "@/lib/jobs";
import { plural } from "@/lib/shapes";
import { storage } from "@/lib/storage";

const PLAYS = /^(h264|vp8|vp9|av1|mp3|aac|opus|vorbis|flac|pcm_\w+)$/,
  BOX = /mp4|mov|webm|matroska|mp3|wav|ogg|flac|aac/;

/** Listen to and look at one upload. */
async function readAsset(a: Asset) {
  const path = await storage.local(a.key),
    work = join(env.dataDir, "work", `asset-${a.id}`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  try {
    const info = await probe(path, env.maxSeconds),
      r = await analyse({ id: a.id, name: a.name, path }, info),
      data: Partial<Asset> = {};
    let summary: string | null = null;
    if (info.kind === "video") {
      await ffmpeg(
        [
          ...SAFE_INPUT,
          "-ss",
          (info.seconds * 0.3).toFixed(2),
          "-i",
          path,
          "-frames:v",
          "1",
          "-update",
          "1",
          "-vf",
          "scale='min(960,iw)':-2",
          "-q:v",
          "4",
          join(work, "poster.jpg"),
        ],
        { timeout: 40 },
      )
        .then(async () => {
          data.posterKey = `posters/${a.id}.jpg`;
          await storage.put(data.posterKey, join(work, "poster.jpg"));
        })
        .catch(() => {});
      if (!PLAYS.test(info.codec) || !BOX.test(info.format)) {
        await ffmpeg([
          ...SAFE_INPUT,
          "-i",
          path,
          "-vf",
          "scale=-2:'min(720,ih)',fps=30,format=yuv420p",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "24",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          join(work, "play.mp4"),
        ]);
        data.playKey = `play/${a.id}.mp4`;
        await storage.put(data.playKey, join(work, "play.mp4"));
      }
      const n = r.asset.role === "talk" ? 6 : 10,
        times = Array.from({ length: n }, (_, k) => ((k + 0.5) * info.seconds) / n);
      await Promise.all(
        times.map((t, k) =>
          ffmpeg(
            [
              ...SAFE_INPUT,
              "-ss",
              t.toFixed(2),
              "-i",
              path,
              "-frames:v",
              "1",
              "-update",
              "1",
              "-vf",
              "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'",
              "-q:v",
              "5",
              join(work, `f${k}.jpg`),
            ],
            { timeout: 40 },
          ).catch(() => {}),
        ),
      );
      const frames = times.flatMap((t, k) => {
        try {
          return [{ t, jpeg: readFileSync(join(work, `f${k}.jpg`)) }];
        } catch {
          return [];
        }
      });
      if (frames.length) {
        try {
          const seen = await watch({
            frames,
            name: a.name,
            said: r.words.map((w) => w.text).join(" "),
            projectId: a.projectId!,
          });
          summary = seen.summary + (seen.private ? " There may be private details on screen." : "");
          if (r.asset.role !== "talk")
            r.asset.role = seen.kind === "screen" ? "screen" : seen.kind === "talking" && r.speech ? "talk" : "broll";
        } catch (e) {
          if (e instanceof AiNotConnected) throw e;
          console.warn(`[worker] could not watch ${a.name}: ${(e as Error).message}`);
        } // the words alone are enough to go on
      }
    }
    if (info.kind === "video")
      await ffmpeg(
        [
          ...SAFE_INPUT,
          "-i",
          path,
          "-an",
          "-vf",
          `fps=${(8 / Math.max(0.5, info.seconds)).toFixed(5)},scale=160:160:force_original_aspect_ratio=increase,crop=160:160,tpad=stop_mode=clone:stop=8,tile=8x1`,
          "-frames:v",
          "1",
          "-update",
          "1",
          "-q:v",
          "5",
          join(work, "strip.jpg"),
        ],
        { timeout: 90 },
      )
        .then(async () => {
          data.stripKey = `posters/${a.id}-strip.jpg`;
          await storage.put(data.stripKey, join(work, "strip.jpg"));
        })
        .catch(() => {});
    else {
      const pcm = await readPcm(path, 8000),
        n = 64,
        step = Math.max(1, Math.floor(pcm.length / n)),
        v = Array.from({ length: n }, (_, k) => {
          let t = 0;
          for (let i = k * step; i < Math.min(pcm.length, (k + 1) * step); i++) t += pcm[i]! ** 2;
          return Math.sqrt(t / step);
        }),
        top = Math.max(...v, 1e-6);
      data.peaks = JSON.stringify(v.map((x) => +Math.max(0.06, x / top).toFixed(2)));
    }
    const key = `analysis/${a.id}.json`,
      stored: Stored = { asset: { ...r.asset, path: "" }, words: r.words, speech: r.speech, faceShare: r.faceShare };
    await storage.text(key, JSON.stringify(stored));
    await db.asset.update({ where: { id: a.id }, data: { ...data, analysisKey: key, summary, state: "ready" } });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function analyseProject(projectId: string, p: { later?: boolean }) {
  const todo = await db.asset.findMany({ where: { projectId, state: "analysing" }, orderBy: { position: "asc" } });
  for (const a of todo) await readAsset(a);
  await understandProject(projectId, { later: p.later });
}

/** Say what was seen, work out what is known, and ask the first question. */
export async function understandProject(projectId: string, o: { later?: boolean; again?: boolean }) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    assets = await roundAssets(p),
    files = await notes(assets),
    b = briefOf(p),
    many = files.length > 1;
  if (!files.length) throw new Error("There are no files to look at.");
  if (
    o.later &&
    (await db.video.count({ where: { projectId } })) &&
    !/\b(new|separate|another) video\b/i.test(b.description)
  ) {
    b.asked = 1;
    await db.project.update({ where: { id: projectId }, data: { brief: JSON.stringify(b), state: "asking" } });
    await say(
      db,
      projectId,
      "assistant",
      "question",
      `I've looked at the new ${files.length > 1 ? "files" : "file"}. What should I do with ${files.length > 1 ? "them" : "it"}?`,
      { topic: "combine", options: ["Make a new video", "Redo my video with it added"], open: true },
    );
    return;
  }
  const room = Math.max(0, MAX_QUESTIONS - 1 - b.asked - (many && !p.mode ? 1 : 0)),
    r = await understand({ files, brief: b, room, projectId });
  const known = { ...b.known, ...Object.fromEntries(Object.entries(r.known).filter(([, v]) => v)) } as typeof b.known;
  const next: Brief & { round?: string[] } = {
    ...emptyBrief(),
    ...b,
    known,
    queue: r.questions.slice(0, room).map((q) => ({ topic: q.topic, text: q.text, options: q.options.slice(0, 4) })),
  };
  let mode = p.mode;
  if (many && !mode && r.known.combine) mode = r.known.combine === "separate" ? "separate" : "combine";
  if (many && !mode)
    next.queue.unshift({
      topic: "combine",
      text: `You added ${files.length} files. Should I join them into one video or edit each one on its own?`,
      options: ["Join them into one video", "Edit each one separately"],
    });
  await db.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: { mode: many ? mode : "combine", ...(p.title === "New video" ? { title: r.title } : {}) },
    });
    await say(tx, projectId, "assistant", "text", r.notice);
    await nextStep(tx, p, next);
  });
}

export async function suggest(projectId: string) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    files = await notes(await roundAssets(p)),
    can = stylesFor(files, p.mode);
  if (can.length < 3) throw new Error("Fewer than three styles suit this upload.");
  const r = await suggestStyles({ files, brief: briefOf(p), styles: can, projectId }),
    picks = r.picks.filter((x, i) => can.some((s) => s.id === x.id) && r.picks.findIndex((y) => y.id === x.id) === i);
  for (const s of can) {
    if (picks.length >= 3) break;
    if (!picks.some((x) => x.id === s.id)) picks.push({ id: s.id, reason: s.about });
  }
  await offerStyles(projectId, picks.slice(0, 3));
}

/** Words typed after a video is done: a change, a new style, or just a chat. */
export async function change(projectId: string, o: { videoId: string; request: string }) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    v = await db.video.findUniqueOrThrow({
      where: { id: o.videoId },
      include: { versions: { include: { renders: { orderBy: { createdAt: "asc" } } }, orderBy: { number: "asc" } } },
    });
  if (v.versions.some((x) => x.renders.some((r) => r.state === "queued" || r.state === "working"))) {
    const e = new Error("wait") as Error & { ms: number };
    e.name = "Wait";
    e.ms = 2500;
    throw e;
  }
  const last =
    [...v.versions].reverse().find((x) => x.plan && x.renders.some((r) => r.state === "done")) ??
    [...v.versions].reverse().find((x) => x.plan);
  if (!last?.plan) {
    await say(
      db,
      projectId,
      "assistant",
      "text",
      "There's no finished video to change yet. Try making it again first.",
    );
    return;
  }
  const plan = JSON.parse(last.plan) as EditPlan,
    c = await planContext(v, plan, plan.style),
    brief = briefOf(p),
    files = await notes(c.rows);
  const ctx: PlanContext = {
    style: c.style,
    aspect: plan.aspect,
    words: c.words,
    assets: c.assets.map((a) => ({ id: a.id, seconds: a.seconds, kind: a.kind })),
    said: `${c.said} ${brief.description} ${o.request}`,
    script: plan.script,
  };
  const r = await changePlan({
    ...ctx,
    plan,
    request: o.request,
    earlier: v.versions.filter((x) => x.request).map((x) => `${x.request} -> ${x.summary ?? ""}`),
    styles: stylesFor(files),
    projectId,
  });
  if (r.action === "answer") {
    await say(db, projectId, "assistant", "text", r.reply);
    return;
  }
  const cost = nextChangeCost(changesSoFar(v.versions)),
    // The shape this video started with, not whichever extra shape was made last.
    shape = last.renders.find((x) => x.state === "done")?.shape ?? plan.aspect;
  try {
    await db.$transaction(async (tx) => {
      const ver = await tx.version.create({
        data: {
          videoId: v.id,
          number: Math.max(...v.versions.map((x) => x.number)) + 1,
          request: o.request,
          summary: r.reply,
          plan: r.action === "change" ? JSON.stringify(r.plan) : null,
        },
      });
      const render = await tx.render.create({ data: { versionId: ver.id, shape, cost, stage: "waiting" } });
      await hold(tx, p.userId, render.id, cost, `Change to ${v.title}`);
      await tx.project.update({
        where: { id: projectId },
        data: { state: "working", ...(r.action === "restyle" ? { styleId: r.style } : {}) },
      });
      await say(tx, projectId, "assistant", "video", r.reply, { videoId: v.id, versionId: ver.id });
      await enqueue(tx, projectId, "render", {
        renderId: render.id,
        ...(r.action === "restyle" ? { styleId: r.style } : {}),
      });
    });
  } catch (e) {
    if (e instanceof NotEnoughCredits) {
      await say(
        db,
        projectId,
        "assistant",
        "error",
        `This change costs ${plural(e.need, "credit")} and you have ${e.have}. Your first ${env.freeChanges} changes were free.`,
        { code: "no_credits" },
      );
      return;
    }
    throw e;
  }
}
