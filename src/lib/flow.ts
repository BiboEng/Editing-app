// The conversation, step by step. Web requests and the worker both move it forward through these functions.
import type { Asset, Project } from "@/generated/prisma/client";
import {
  type Answer,
  type Brief,
  emptyBrief,
  type FileNote,
  MAX_QUESTIONS,
  type Question,
  type Topic,
  YOU_DECIDE,
} from "@/ai/brief";
import type { TimedWord } from "@/engine/transcribe";
import type { Asset as FilmAsset } from "@/engine/film";
import { type InputKind, type Style, style as findStyle, styles } from "@/engine/styles";
import { type Aspect, type EditPlan, SCRIPT, scriptWords, type SpokenWord } from "@/engine/plan";
import { changeCost, creditsFor, giveBack, hold } from "./credits";
import { db, parse, type Tx } from "./db";
import { Problem } from "./http-errors";
import { enqueue } from "./jobs";
import { plural } from "./shapes";
import { storage } from "./storage";

type Kind = "text" | "upload" | "question" | "styles" | "confirm" | "video" | "error";
export const say = (
  tx: Tx | typeof db,
  projectId: string,
  role: "user" | "assistant",
  kind: Kind,
  text: string,
  data: object = {},
) => tx.message.create({ data: { projectId, role, kind, text, data: JSON.stringify(data) } });
export const briefOf = (p: { brief: string }): Brief & { round?: string[] } => ({
  ...emptyBrief(),
  ...parse(p.brief, {}),
});
const save = (tx: Tx | typeof db, id: string, brief: Brief, more: object = {}) =>
  tx.project.update({ where: { id }, data: { brief: JSON.stringify(brief), ...more } });

export async function own(projectId: string, userId: string) {
  const p = await db.project.findFirst({ where: { id: projectId, userId } });
  if (!p) throw new Problem(404, "We couldn't find that project.", "not_found");
  return p;
}

/* ---------- what is in the files ---------- */
export interface Stored {
  asset: FilmAsset;
  words: TimedWord[];
  speech: boolean;
  faceShare: number;
}
export const loadAnalysis = async (a: Asset): Promise<Stored | null> => {
  if (!a.analysisKey) return null;
  const { readFile } = await import("node:fs/promises");
  const s = JSON.parse(await readFile(await storage.local(a.analysisKey), "utf8")) as Stored;
  s.asset.id = a.id;
  s.asset.path = await storage.local(a.key);
  return s;
};

const shapeWord = (w: number, h: number) =>
  !w ? "sound only" : w / h > 1.2 ? "wide" : w / h < 0.85 ? "vertical" : "square";
/** Files of the current round, in order. */
export async function roundAssets(p: Project) {
  const all = await db.asset.findMany({
      where: { projectId: p.id, state: { not: "failed" } },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    r = briefOf(p).round;
  return r?.length ? all.filter((a) => r.includes(a.id)) : all;
}
export async function notes(assets: Asset[]): Promise<FileNote[]> {
  return Promise.all(
    assets.map(async (a) => {
      const s = await loadAnalysis(a),
        said = s?.words.map((w) => w.text).join(" ") ?? "";
      return {
        id: a.id,
        name: a.name,
        kind: a.kind as "video" | "audio",
        seconds: a.seconds,
        shape: shapeWord(a.width, a.height),
        role: s?.asset.role ?? (a.kind === "audio" ? "voice" : "broll"),
        words: s?.words.length ?? 0,
        said: said.length > 2600 ? `${said.slice(0, 1800)} ... ${said.slice(-700)}` : said,
        summary: a.summary,
      };
    }),
  );
}
/** One numbered list of every spoken word, across files, in order. */
export function spoken(all: Stored[]): SpokenWord[] {
  let i = 0;
  return all.flatMap((s) => s.words.map((w) => ({ i: i++, asset: s.asset.id, text: w.text, s: w.s, e: w.e })));
}

/** The words, files and rules a plan for this video is written against. */
export async function planContext(video: { assetIds: string }, plan: EditPlan | null, styleId: string) {
  const ids = parse<string[]>(video.assetIds, []),
    rows = await db.asset.findMany({ where: { id: { in: ids } } }),
    stored = (
      await Promise.all(
        ids
          .map((id) => rows.find((r) => r.id === id))
          .filter((r) => !!r)
          .map((r) => loadAnalysis(r)),
      )
    ).filter((s): s is Stored => !!s);
  if (!stored.length) throw new Error("The files for this video are gone.");
  let words = spoken(stored);
  const assets = stored.map((s) => s.asset),
    script = plan?.script ?? null;
  if (script) {
    const s = scriptWords(script);
    words = s.words;
    assets.push({
      id: SCRIPT,
      name: "On-screen text",
      path: "",
      kind: "script",
      w: 0,
      h: 0,
      fps: 0,
      seconds: s.seconds,
      hasAudio: false,
      hdr: false,
      role: "voice",
      faces: [],
      quiet: [],
    });
  }
  return { stored, rows, assets, words, style: findStyle(styleId), said: words.map((w) => w.text).join(" ") };
}

/** Which kind of input this is, for choosing styles. */
export const inputOf = (f: FileNote[]): InputKind =>
  f.some((x) => x.role === "talk") ? "talking" : f.some((x) => x.kind === "video") ? "screen" : "audio";
/** Every style these files can be made into. A style told by a voice also works with a talking video or a silent recording: it uses the sound, or written lines. */
export function stylesFor(f: FileNote[], mode?: string | null): Style[] {
  // Made separately, every file has to work on its own. Joined, one talking video is enough.
  const kinds = mode === "separate" ? [...new Set(f.map((x) => inputOf([x])))] : [inputOf(f)],
    // Footage joined to something else has to be seen, so the style needs a scene that can show it.
    footage = mode !== "separate" && f.length > 1 && f.some((x) => x.kind === "video" && !x.words);
  return [...styles().values()].filter(
    (s) =>
      !s.comingSoon &&
      kinds.every((k) => s.inputs.includes(k) || s.inputs.includes("audio")) &&
      (!footage || Object.values(s.scenes).some((x) => x.graphics.includes("clip"))),
  );
}

/** The shape to start with: where it will be posted, then the person's setting, then what the style was made for. */
export function firstShape(b: Brief, s: Style, setting?: string | null): Aspect {
  const t = [b.description, b.known.platform, ...b.answers.filter((a) => a.topic === "platform").map((a) => a.answer)]
    .join(" ")
    .toLowerCase();
  if (/16:9|widescreen|landscape/.test(t)) return "16:9";
  if (/1:1|square/.test(t)) return "1:1";
  if (/9:16|vertical|shorts|tiktok|reel|stories|story|snapchat/.test(t)) return "9:16";
  if (/youtube|website|web page|landing|presentation|slides|vimeo|\btv\b/.test(t)) return "16:9";
  if (/linkedin|facebook|instagram post|feed/.test(t)) return "1:1";
  return setting === "9:16" || setting === "1:1" || setting === "16:9" ? setting : s.aspect;
}

/* ---------- moving forward ---------- */
/** Ask the next question, or move on to styles. */
export async function nextStep(tx: Tx | typeof db, p: { id: string }, b: Brief & { round?: string[] }) {
  const q = b.queue[0];
  if (q && b.asked < MAX_QUESTIONS - 1) {
    b.queue = b.queue.slice(1);
    b.asked++;
    await save(tx, p.id, b, { state: "asking" });
    await say(tx, p.id, "assistant", "question", q.text, {
      topic: q.topic,
      options: [...q.options.filter((o) => o.toLowerCase() !== YOU_DECIDE.toLowerCase()), YOU_DECIDE],
      open: true,
    });
    return;
  }
  b.queue = [];
  await save(tx, p.id, b, { state: "thinking" });
  await enqueue(tx, p.id, "suggest");
}

const openQuestion = async (tx: Tx | typeof db, projectId: string) => {
  const m = await tx.message.findFirst({ where: { projectId, kind: "question" }, orderBy: { createdAt: "desc" } });
  const d = m && parse<{ open?: boolean; topic?: Topic; options?: string[] }>(m.data, {});
  return m && d?.open ? { m, d } : null;
};

export async function answer(
  projectId: string,
  userId: string,
  messageId: string | null,
  value: string,
  typed = false,
) {
  await own(projectId, userId);
  await db.$transaction(async (tx) => {
    const open = await openQuestion(tx, projectId);
    if (!open || (messageId && open.m.id !== messageId)) return; // a second click on an old button does nothing
    const p = await tx.project.findUniqueOrThrow({ where: { id: projectId } }),
      b = briefOf(p),
      topic = open.d.topic!;
    await tx.message.update({
      where: { id: open.m.id },
      data: { data: JSON.stringify({ ...open.d, open: false, answer: value }) },
    });
    if (!typed) await say(tx, projectId, "user", "text", value);
    b.answers.push({ topic, question: open.m.text, answer: value } satisfies Answer);
    if (topic === "combine") {
      const extra = /new video|on its own|just this/i.test(value),
        sep = /separate|each|own/i.test(value) && !extra;
      if (open.d.options?.some((o) => /redo|added/i.test(o))) {
        if (/redo|added/i.test(value)) delete b.round;
        await tx.project.update({ where: { id: projectId }, data: { mode: "combine" } });
        await save(tx, projectId, b, { state: "thinking" });
        await enqueue(tx, projectId, "understand", { again: true });
        return;
      }
      await tx.project.update({ where: { id: projectId }, data: { mode: sep ? "separate" : "combine" } });
    }
    await nextStep(tx, p, b);
  });
}

export async function offerStyles(projectId: string, picks: { id: string; reason: string }[]) {
  await db.$transaction(async (tx) => {
    const p = await tx.project.findUniqueOrThrow({ where: { id: projectId } }),
      b = briefOf(p);
    b.suggestions = picks;
    await save(tx, projectId, b, { state: "styles" });
    await say(tx, projectId, "assistant", "styles", "These three would suit it best. Which one do you like?", {
      picks,
      open: true,
    });
  });
}

export const costOf = (assets: { seconds: number }[], mode: string | null) =>
  mode === "separate"
    ? assets.reduce((n, a) => n + creditsFor(a.seconds), 0)
    : creditsFor(assets.reduce((n, a) => n + a.seconds, 0));

export async function chooseStyle(projectId: string, userId: string, styleId: string) {
  const p = await own(projectId, userId),
    s = styles().get(styleId);
  if (!s || s.comingSoon) throw new Problem(400, "That style isn't available yet.", "style");
  if (!["styles", "ready", "asking", "thinking"].includes(p.state))
    throw new Problem(409, "This video is already being made.", "state");
  const assets = await roundAssets(p);
  if (!stylesFor(await notes(assets), p.mode).some((x) => x.id === styleId))
    throw new Problem(400, "That style needs a different kind of file than the one you uploaded.", "style");
  await db.$transaction(async (tx) => {
    for (const m of await tx.message.findMany({
      where: { projectId, kind: { in: ["styles", "confirm", "question"] } },
    })) {
      const d = parse<{ open?: boolean }>(m.data, {});
      if (d.open)
        await tx.message.update({
          where: { id: m.id },
          data: { data: JSON.stringify({ ...d, open: false, ...(m.kind === "styles" ? { chosen: styleId } : {}) }) },
        });
    }
    await tx.project.update({ where: { id: projectId }, data: { styleId, state: "ready" } });
    await say(tx, projectId, "user", "text", s.name);
    const cost = costOf(assets, p.mode),
      n = p.mode === "separate" ? assets.length : 1;
    await say(
      tx,
      projectId,
      "assistant",
      "confirm",
      n > 1
        ? `Great, I have everything I need. I'll make ${n} videos in the ${s.name} style.`
        : `Great, I have everything I need for the ${s.name} style.`,
      { cost, count: n, styleId, open: true },
    );
  });
}

/** Start the first render. The state change is the lock: a double click finds the project no longer ready. */
export async function make(projectId: string, userId: string) {
  const p = await own(projectId, userId),
    b = briefOf(p),
    assets = await roundAssets(p),
    s = p.styleId ? styles().get(p.styleId) : null;
  if (!s) throw new Problem(409, "Please pick a style first.", "state");
  if (!assets.length) throw new Problem(409, "The files for this video are gone. Please upload them again.", "files");
  const setting = await db.settings.findUnique({ where: { userId } }),
    shape = firstShape(b, s, setting?.defaultShape),
    groups = p.mode === "separate" ? assets.map((a) => [a]) : [assets];
  return db.$transaction(async (tx) => {
    const locked = await tx.project.updateMany({
      where: { id: projectId, state: "ready" },
      data: { state: "working", error: null },
    });
    if (!locked.count) return { started: false };
    for (const m of await tx.message.findMany({ where: { projectId, kind: "confirm" } })) {
      const d = parse<object>(m.data, {});
      await tx.message.update({ where: { id: m.id }, data: { data: JSON.stringify({ ...d, open: false }) } });
    }
    const from = await tx.video.count({ where: { projectId } });
    for (const [k, g] of groups.entries()) {
      const cost = creditsFor(g.reduce((n, a) => n + a.seconds, 0)),
        v = await tx.video.create({
          data: {
            projectId,
            title: groups.length > 1 ? g[0]!.name.replace(/\.[^.]+$/, "") : p.title,
            assetIds: JSON.stringify(g.map((a) => a.id)),
            position: from + k,
          },
        }),
        ver = await tx.version.create({ data: { videoId: v.id, number: 1 } }),
        r = await tx.render.create({ data: { versionId: ver.id, shape, cost, stage: "waiting" } });
      await hold(
        tx,
        userId,
        r.id,
        cost,
        `${v.title} (${plural(Math.ceil(g.reduce((n, a) => n + a.seconds, 0) / 60), "minute")})`,
      );
      await say(tx, projectId, "assistant", "video", "", { videoId: v.id, versionId: ver.id });
      await enqueue(tx, projectId, "render", { renderId: r.id });
    }
    return { started: true };
  });
}

/** Another shape of a finished version. Always free. */
export async function addShape(userId: string, versionId: string, shape: Aspect) {
  const v = await db.version.findFirst({
    where: { id: versionId, video: { project: { userId } } },
    include: { video: true, renders: true },
  });
  if (!v) throw new Problem(404, "We couldn't find that video.", "not_found");
  if (!v.plan) throw new Problem(409, "This version isn't ready yet.", "state");
  const old = v.renders.find((r) => r.shape === shape);
  if (old && !["failed", "cancelled"].includes(old.state)) return { renderId: old.id };
  return db.$transaction(async (tx) => {
    if (old) await tx.render.deleteMany({ where: { id: old.id, state: { in: ["failed", "cancelled"] } } });
    const r = await tx.render.create({ data: { versionId, shape, cost: 0, stage: "waiting" } });
    await enqueue(tx, v.video.projectId, "render", { renderId: r.id });
    await tx.project.update({ where: { id: v.video.projectId }, data: { state: "working" } });
    return { renderId: r.id };
  });
}

/** Make a failed or stopped render again. It costs what it cost before, because those credits were returned. */
export async function retryRender(userId: string, renderId: string) {
  const r = await db.render.findFirst({
    where: { id: renderId, version: { video: { project: { userId } } } },
    include: { version: { include: { video: true } } },
  });
  if (!r) throw new Problem(404, "We couldn't find that video.", "not_found");
  return db.$transaction(async (tx) => {
    const gone = await tx.render.deleteMany({ where: { id: r.id, state: { in: ["failed", "cancelled"] } } });
    if (!gone.count) return { renderId: r.id };
    const n = await tx.render.create({
      data: { versionId: r.versionId, shape: r.shape, cost: r.cost, stage: "waiting" },
    });
    await hold(tx, userId, n.id, r.cost, `${r.version.video.title} (trying again)`);
    await enqueue(tx, r.version.video.projectId, "render", { renderId: n.id });
    await tx.project.update({ where: { id: r.version.video.projectId }, data: { state: "working" } });
    return { renderId: n.id };
  });
}

/** Stop a render the person no longer wants. The credits go back at once; the worker notices within a second and stops drawing. */
export async function cancel(userId: string, renderId: string) {
  const r = await db.render.findFirst({
    where: { id: renderId, version: { video: { project: { userId } } } },
    include: { version: { include: { video: true } } },
  });
  if (!r) throw new Problem(404, "We couldn't find that video.", "not_found");
  const stopped = await db.render.updateMany({
    where: { id: renderId, state: { in: ["queued", "working"] } },
    data: { state: "cancelled", finishedAt: new Date(), stage: null },
  });
  if (stopped.count) await giveBack(renderId, "Stopped, credits returned");
  return r;
}

/** Everything the person types or uploads comes through here. */
export async function send(
  projectId: string,
  userId: string,
  text: string,
  assetIds: string[],
  videoId?: string | null,
) {
  const p = await own(projectId, userId),
    b = briefOf(p),
    fresh = assetIds.length
      ? await db.asset.findMany({
          where: { id: { in: assetIds }, userId, projectId, state: "uploaded" },
          orderBy: { createdAt: "asc" },
        })
      : [];
  if (!text && !fresh.length) throw new Problem(400, "Add a file or write something first.", "empty");
  if (fresh.length) {
    await db.$transaction(async (tx) => {
      const later = p.state === "done" || p.state === "working";
      let n = await tx.asset.count({ where: { projectId, state: { not: "uploaded" } } });
      for (const a of fresh)
        await tx.asset.update({ where: { id: a.id }, data: { state: "analysing", position: n++ } });
      await say(tx, projectId, "user", "upload", text, { files: fresh.map((a) => a.id) });
      for (const m of await tx.message.findMany({
        where: { projectId, kind: { in: ["styles", "confirm", "question"] } },
      })) {
        const d = parse<{ open?: boolean }>(m.data, {});
        if (d.open)
          await tx.message.update({ where: { id: m.id }, data: { data: JSON.stringify({ ...d, open: false }) } });
      }
      const nb = later
        ? { ...emptyBrief(), description: text, round: fresh.map((a) => a.id), later: true }
        : { ...b, description: [b.description, text].filter(Boolean).join("\n"), queue: [] };
      await save(tx, projectId, nb, {
        state: "analysing",
        error: null,
        ...(later ? { styleId: null, mode: null } : {}),
      });
      await enqueue(tx, projectId, "analyse", { later });
    });
    return;
  }
  if (!(await db.asset.count({ where: { projectId } }))) {
    await say(db, projectId, "user", "text", text);
    await say(
      db,
      projectId,
      "assistant",
      "text",
      "Add a video or sound file first, and I'll take it from there. The upload button is at the top of the box.",
    );
    return;
  }
  await say(db, projectId, "user", "text", text);
  if (p.state === "asking") return answer(projectId, userId, null, text, true);
  if (p.state === "analysing" || p.state === "thinking") {
    b.description = [b.description, text].filter(Boolean).join("\n");
    await save(db, projectId, b);
    return;
  }
  if (p.state === "styles" || p.state === "ready") {
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ""),
      named = [...styles().values()].find((s) => flat(text).includes(flat(s.name)) || flat(text).includes(flat(s.id)));
    if (named && !named.comingSoon) return chooseStyle(projectId, userId, named.id).then(() => undefined);
    b.answers.push({ topic: "keep", question: "Anything else?", answer: text });
    await save(db, projectId, b, p.state === "styles" ? { state: "thinking" } : {});
    if (p.state === "styles") await enqueue(db, projectId, "suggest");
    else await say(db, projectId, "assistant", "text", "Got it, I'll take that into account.");
    return;
  }
  const v = videoId
    ? await db.video.findFirst({ where: { id: videoId, projectId } })
    : await db.video.findFirst({ where: { projectId }, orderBy: { position: "desc" } });
  if (!v) {
    await say(db, projectId, "assistant", "text", "Tell me a bit more after your files are ready.");
    return;
  }
  await enqueue(db, projectId, "change", { videoId: v.id, request: text });
}

/** How many changes a video has had, for what the next one costs. */
export const changesSoFar = (versions: { request: string | null; renders: { state: string }[] }[]) =>
  versions.filter((v) => v.request && v.renders.some((r) => !["failed", "cancelled"].includes(r.state))).length;
export const nextChangeCost = (n: number) => changeCost(n);
export type { Question };
