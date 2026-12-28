import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Brief, emptyBrief, type FileNote, MAX_QUESTIONS } from "@/ai/brief";
import type { PlanContext } from "@/ai/draft";
import { AiNotConnected } from "@/ai/openrouter";
import { changePlan } from "@/ai/planner";
import { suggestStyles, tooLong, understand, watch } from "@/ai/understand";
import { analyse } from "@/engine/analyse";
import { ffmpeg, readPcm, SAFE_INPUT } from "@/engine/ff";
import { makeFilm } from "@/engine/film";
import type { EditPlan } from "@/engine/plan";
import { probe } from "@/engine/probe";
import { rulesOf, style as findStyle } from "@/engine/styles";
import type { Asset } from "@/generated/prisma/client";
import { hold, NotEnoughCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import {
  briefOf,
  changesSoFar,
  findMusic,
  freshBrief,
  LATER,
  laterOptions,
  lastPlan,
  mainAssets,
  nextChangeCost,
  nextStep,
  notes,
  offerStyles,
  pictured,
  planContext,
  redo,
  redoCost,
  restart,
  roundAssets,
  say,
  type Stored,
  stylesFor,
  tracksOf,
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

const nameOf = (f: { name: string }) => {
  const n = f.name.replace(/\.[^.]+$/, "");
  return `“${n.length > 60 ? `${n.slice(0, 57).trim()}...` : n}”`;
};

/** Files that arrived after a video was made. True when it is clear what to do with them, or when that was asked. */
async function placeLater(projectId: string, files: FileNote[]) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    b = briefOf(p),
    text = b.description,
    fresh = /\b(new|separate|another|different) (video|one|edit)\b/i.test(text),
    c = await redoCost(projectId, b.videoId, files);
  if (!c || fresh) return false;
  // The video these files may belong to is still being made. Look again when it is there.
  if (c.video.versions.some((x) => x.renders.some((r) => r.state === "queued" || r.state === "working")))
    throw Object.assign(new Error("wait"), { name: "Wait", ms: 2500 });
  const one = files.length === 1 ? files[0]! : null;
  // One song on its own goes under the finished video. Nothing else has to be asked.
  if (
    one &&
    one.hasAudio !== false &&
    one.role !== "talk" &&
    lastPlan(c.video) &&
    ((one.kind === "audio" && !one.words) ||
      /\bas (the |my |a )?(background )?(music|song|soundtrack|audio)\b|\bbackground (music|audio|sound|song)\b|\b(use|add|play|put) (this|the|my) (song|music|soundtrack|track)\b/i.test(
        text,
      ))
  ) {
    await db.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: projectId },
        data: { brief: JSON.stringify(b.before ?? emptyBrief()), state: "done" },
      });
      await enqueue(tx, projectId, "change", {
        videoId: c.video.id,
        request: text || `Use ${nameOf(one)} as the background music`,
        music: one.id,
      });
    });
    return true;
  }
  if (!c.cost && /\b(add|include|insert|put|join|redo|show|use)\b/i.test(text)) {
    if (!(await redo(projectId))) await restart(projectId);
    return true;
  }
  b.asked = 1;
  await db.project.update({ where: { id: projectId }, data: { brief: JSON.stringify(b), state: "asking" } });
  await say(
    db,
    projectId,
    "assistant",
    "question",
    `I've looked at the new ${one ? "file" : "files"}. What should I do with ${one ? "it" : "them"}?`,
    { topic: "combine", options: laterOptions(c.cost), open: true },
  );
  return true;
}

/** Say what was seen, work out what is known, and ask the first question. */
export async function understandProject(projectId: string, o: { later?: boolean; again?: boolean }) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    assets = await roundAssets(p),
    files = await notes(assets);
  if (!files.length) throw new Error("There are no files to look at.");
  if (o.later && (await placeLater(projectId, files))) return;
  const b = freshBrief(briefOf(p)),
    // A song that came along is not a second video, so there is nothing to join.
    sure = findMusic(files, b.description),
    could = files.length - (sure ? 1 : 0) > 1,
    was = o.later ? null : p.mode,
    room = Math.max(0, MAX_QUESTIONS - 1 - b.asked - (could && !was ? 1 : 0)),
    r = await understand({ files, brief: b, room, projectId }),
    music = b.music ?? sure ?? findMusic(files, b.description, r.music),
    main = files.filter((f) => f.id !== music),
    many = main.length > 1;
  const known = { ...b.known, ...Object.fromEntries(Object.entries(r.known).filter(([, v]) => v)) } as typeof b.known;
  const next: Brief & { round?: string[] } = {
    ...emptyBrief(),
    ...b,
    known,
    music,
    queue: r.questions
      .map((q) => ({
        topic: q.topic,
        text: q.text,
        options: q.options.filter((x) => q.topic !== "cut" || !tooLong(x, main)).slice(0, 4),
      }))
      .filter((q) => q.options.length > 1 && !known[q.topic])
      .slice(0, room),
  };
  let mode = was;
  if (many && !mode && r.known.combine) mode = r.known.combine === "separate" ? "separate" : "combine";
  if (many && !mode)
    next.queue.unshift({
      topic: "combine",
      text: `You added ${main.length} files${music ? " besides the music" : ""}. Should I join them into one video or edit each one on its own?`,
      options: ["Join them into one video", "Edit each one separately"],
    });
  await db.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: { mode: many ? mode : "combine", ...(p.title === "New video" ? { title: r.title } : {}) },
    });
    const song = files.find((f) => f.id === music);
    await say(
      tx,
      projectId,
      "assistant",
      "text",
      song
        ? `${r.notice}\n\nI'll play ${nameOf(song)} as the background music. It doesn't cost any credits.`
        : r.notice,
    );
    await nextStep(tx, p, next);
  });
}

export async function suggest(projectId: string) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    files = await notes(await mainAssets(p)),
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
export async function change(projectId: string, o: { videoId: string; request: string; music?: string }) {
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
  const got = lastPlan(v);
  if (!got) {
    await say(
      db,
      projectId,
      "assistant",
      "text",
      "There's no finished video to change yet. Try making it again first.",
    );
    return;
  }
  const { ver: last, plan } = got,
    c = await planContext(v, plan, plan.style),
    brief = briefOf(p),
    files = await pictured(c.rows, plan.music.asset);
  const ctx: PlanContext = {
    style: c.style,
    aspect: plan.aspect,
    words: c.words,
    assets: c.assets.map((a) => ({ id: a.id, seconds: a.seconds, kind: a.kind })),
    said: `${c.said} ${brief.description} ${files.map((f) => f.summary ?? "").join(" ")} ${o.request}`,
    script: plan.script,
    tracks: await tracksOf(projectId, c.words),
  };
  /** Everything that can be seen or heard in the finished video, so a change that does nothing is noticed. */
  const effect = (x: EditPlan) => {
    let film: unknown;
    try {
      const f = makeFilm(x, { words: c.words, assets: c.assets, rules: rulesOf(findStyle(x.style)) });
      film = [f.shots, f.words, f.scenes, x.captions.on && f.captions, f.burns];
    } catch (e) {
      film = String(e);
    }
    const m = x.music,
      quiet = m.level === 0 || (!m.asset && m.bed === "none");
    return JSON.stringify([
      film,
      x.captions.on ? x.captions : false,
      x.look,
      quiet ? "no music" : [m.asset ?? m.bed, m.level],
      x.sounds.on && x.sounds.level ? x.sounds : false,
    ]);
  };
  const r = await changePlan({
    ...ctx,
    plan,
    request: o.request,
    earlier: v.versions.filter((x) => x.request).map((x) => `${x.request} -> ${x.summary ?? ""}`),
    styles: stylesFor(files),
    projectId,
    effect,
    own: o.music,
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
      // Kept with the project too, so a later version in another style plays the same song.
      const song = r.action === "change" ? r.plan.music.asset : (plan.music.asset ?? brief.music ?? null);
      if (song !== (brief.music ?? null))
        await tx.project.update({
          where: { id: projectId },
          data: { brief: JSON.stringify({ ...brief, music: song }) },
        });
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
