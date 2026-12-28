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
import { askedTrack, soundsLikeMusic, type Track } from "@/ai/draft";
import type { TimedWord } from "@/engine/transcribe";
import type { Asset as FilmAsset } from "@/engine/film";
import { type InputKind, showsSpeaker, type Style, style as findStyle, styles } from "@/engine/styles";
import { type Aspect, type EditPlan, readPlan, SCRIPT, scriptWords, type SpokenWord } from "@/engine/plan";
import { balance, changeCost, creditsFor, giveBack, hold, NotEnoughCredits } from "./credits";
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
/** The files that make up the picture and the speech. Background music is not one of them, so it is never priced or joined. */
export const mainAssets = async (p: Project) => {
  const all = await roundAssets(p),
    music = briefOf(p).music,
    rest = all.filter((a) => a.id !== music);
  return rest.length ? rest : all;
};
const asTrack = (f: FileNote): Track => ({
  id: f.id,
  name: f.name,
  about: f.summary,
  sound: f.kind === "audio" && !f.words,
});
/** Files in a project whose sound could play under a video: everything with sound that is not somebody speaking in it. */
export async function tracksOf(projectId: string, words: SpokenWord[] = []): Promise<Track[]> {
  const all = await notes(
      await db.asset.findMany({ where: { projectId, state: "ready" }, orderBy: { position: "asc" } }),
    ),
    speaks = new Set(words.map((w) => w.asset));
  return all.filter((f) => f.hasAudio !== false && !speaks.has(f.id)).map(asTrack);
}
/**
 * Which of these files is background music. What the person wrote counts first, then what the AI made of it (`guess`, a
 * file number), then a sound file nobody speaks in that came along with something else.
 */
export function findMusic(files: FileNote[], text: string, guess?: number | null): string | null {
  if (files.length < 2) return null;
  const could = files.filter((f) => f.hasAudio !== false && (!f.words || soundsLikeMusic(asTrack(f)))),
    asked = askedTrack(text, could.map(asTrack));
  if (asked) return asked;
  const g = guess ? files[guess - 1] : undefined;
  if (g && g.hasAudio !== false && g.role !== "talk") return g.id;
  const plain = files.filter((f) => f.kind === "audio" && !f.words);
  return plain.length === 1 ? plain[0]!.id : null;
}
/** Notes on the files of a video that are seen or spoken in. One that has become its music no longer decides the style. */
export const pictured = async (assets: Asset[], music?: string | null) => {
  const rest = assets.filter((a) => a.id !== music);
  return notes(rest.length ? rest : assets);
};
/** Where the music of a plan is on this machine. */
export async function musicPath(plan: EditPlan, projectId: string) {
  if (!plan.music.asset) return null;
  const a = await db.asset.findFirst({ where: { id: plan.music.asset, projectId } });
  return a ? storage.local(a.key) : null;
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
        hasAudio: a.hasAudio,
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

/** The words on the buttons when a file is added to a finished video. The price is part of the choice. */
export const LATER = { fresh: "Make a new video", redo: "Redo my video with it added" };
export const laterOptions = (cost: number) => [
  LATER.fresh,
  `${LATER.redo} (${cost ? plural(cost, "credit") : "free"})`,
];

/** The video a change is meant for: the one that was pointed at, or the newest. */
const videoWith = (projectId: string, videoId?: string | null) =>
  db.video.findFirst({
    where: { projectId, ...(videoId ? { id: videoId } : {}) },
    orderBy: { position: "desc" },
    include: { versions: { orderBy: { number: "asc" }, include: { renders: { orderBy: { createdAt: "asc" } } } } },
  });
type WithVersions = NonNullable<Awaited<ReturnType<typeof videoWith>>>;
/** The version a change starts from: the newest finished one. */
export const lastPlan = (v: Pick<WithVersions, "versions">) => {
  const back = [...v.versions].reverse(),
    ver = back.find((x) => x.plan && x.renders.some((r) => r.state === "done")) ?? back.find((x) => x.plan);
  return ver?.plan ? { ver, plan: readPlan(ver.plan) } : null;
};
/** What it costs to put more files into a finished video: the change itself, and any minutes that are new. */
export async function redoCost(projectId: string, videoId: string | null | undefined, fresh: { seconds: number }[]) {
  const v = await videoWith(projectId, videoId);
  if (!v) return null;
  const old = await db.asset.findMany({ where: { id: { in: parse<string[]>(v.assetIds, []) } } }),
    before = old.reduce((n, a) => n + a.seconds, 0),
    after = before + fresh.reduce((n, a) => n + a.seconds, 0);
  return { video: v, cost: changeCost(changesSoFar(v.versions)) + creditsFor(after) - creditsFor(before) };
}

/** A new version of a finished video, planned again from the start: in another style, or with more files in it. */
async function again(
  tx: Tx,
  p: { id: string; userId: string },
  v: WithVersions,
  o: { styleId: string; cost: number; request: string; reply: string; note: string },
) {
  const last = lastPlan(v),
    shape = last?.ver.renders.find((r) => r.state === "done")?.shape ?? last?.plan.aspect ?? "9:16",
    ver = await tx.version.create({
      data: {
        videoId: v.id,
        number: Math.max(0, ...v.versions.map((x) => x.number)) + 1,
        request: o.request,
        summary: o.reply,
      },
    }),
    r = await tx.render.create({ data: { versionId: ver.id, shape, cost: o.cost, stage: "waiting" } });
  await hold(tx, p.userId, r.id, o.cost, o.note);
  await tx.project.update({ where: { id: p.id }, data: { state: "working", styleId: o.styleId, error: null } });
  await say(tx, p.id, "assistant", "video", o.reply, { videoId: v.id, versionId: ver.id });
  await enqueue(tx, p.id, "render", { renderId: r.id, styleId: o.styleId });
}

/** Make a finished video again with the files that were just added. False when its style has no place to show them. */
export async function redo(projectId: string): Promise<boolean> {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    b = briefOf(p),
    fresh = await roundAssets(p),
    c = await redoCost(projectId, b.videoId, fresh),
    last = c && lastPlan(c.video);
  if (!c || !last) return false;
  const ids = [...new Set([...parse<string[]>(c.video.assetIds, []), ...fresh.map((a) => a.id)])],
    rows = await db.asset.findMany({ where: { id: { in: ids } } }),
    before = b.before ?? emptyBrief(),
    text = b.description,
    next: Brief = {
      ...before,
      description: [before.description, text].filter(Boolean).join("\n"),
      music: last.plan.music.asset ?? before.music ?? null,
    };
  if (!stylesFor(await pictured(rows, next.music), "combine").some((s) => s.id === last.plan.style)) return false;
  const name = fresh.length > 1 ? "the new files" : `“${fresh[0]!.name.replace(/\.[^.]+$/, "")}”`;
  await db.$transaction(async (tx) => {
    // New files go last, so the word numbers in older versions still point at the same words.
    await tx.video.update({ where: { id: c.video.id }, data: { assetIds: JSON.stringify(ids) } });
    await save(tx, projectId, next);
    await again(tx, p, c.video, {
      styleId: last.plan.style,
      cost: c.cost,
      request: text || `Add ${name}`,
      reply: `Making it again with ${name} added.`,
      note: `${c.video.title} (with ${name})`,
    });
  });
  return true;
}
/** The new files become a video of their own. What was said about where it goes and what it is for still holds. */
export function freshBrief(b: Brief & { round?: string[] }): Brief & { round?: string[] } {
  const old = b.before;
  if (!old) return b;
  const { before: _, videoId: __, ...rest } = b,
    keep = (t: string) => t === "platform" || t === "goal";
  return {
    ...rest,
    known: {
      ...(Object.fromEntries(Object.entries(old.known).filter(([k]) => keep(k))) as Brief["known"]),
      ...b.known,
    },
    answers: [...old.answers.filter((a) => keep(a.topic)), ...b.answers],
  };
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
  const first = await openQuestion(db, projectId);
  if (first && (!messageId || first.m.id === messageId) && first.d.options?.includes(LATER.fresh)) {
    if (!/redo|add|join|together|same/i.test(value) || /new video/i.test(value)) value = LATER.fresh;
    else {
      const b = briefOf(await own(projectId, userId)),
        c = await redoCost(projectId, b.videoId, await roundAssets(await own(projectId, userId))),
        have = await balance(userId);
      // Checked before the question is closed, so without enough credits it can still be answered another way.
      if (c && have < c.cost) throw new NotEnoughCredits(c.cost, have);
      const mine = await db.message.updateMany({
        where: { id: first.m.id, data: first.m.data },
        data: { data: JSON.stringify({ ...first.d, open: false, answer: value }) },
      });
      if (!mine.count) return; // a second click
      if (!typed) await say(db, projectId, "user", "text", value);
      if (!(await redo(projectId))) await restart(projectId);
      return;
    }
  }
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
      if (open.d.options?.includes(LATER.fresh)) {
        await tx.project.update({ where: { id: projectId }, data: { mode: null, styleId: null } });
        await save(tx, projectId, freshBrief({ ...b, answers: b.answers.slice(0, -1) }), { state: "thinking" });
        await enqueue(tx, projectId, "understand", { again: true });
        return;
      }
      await tx.project.update({ where: { id: projectId }, data: { mode: sep ? "separate" : "combine" } });
    }
    await nextStep(tx, p, b);
  });
}

/** The style of the finished video can't show the new files: keep everything that is known and pick another style. */
export async function restart(projectId: string) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId } }),
    b = briefOf(p),
    v = await videoWith(projectId, b.videoId),
    old = b.before ?? emptyBrief(),
    round = [...new Set([...parse<string[]>(v?.assetIds, []), ...(b.round ?? [])])],
    next: Brief & { round?: string[] } = {
      ...old,
      description: [old.description, b.description].filter(Boolean).join("\n"),
      music: (v && lastPlan(v)?.plan.music.asset) ?? old.music ?? null,
      round,
    };
  await db.$transaction(async (tx) => {
    await say(
      tx,
      projectId,
      "assistant",
      "text",
      v && lastPlan(v)
        ? "The style of that video has no place to show another clip, so let's pick one that does. I kept your other answers."
        : "Let's make your video with everything you've added. I kept your other answers.",
    );
    await tx.project.update({ where: { id: projectId }, data: { mode: "combine", styleId: null } });
    await save(tx, projectId, next, { state: "thinking" });
    await enqueue(tx, projectId, "suggest");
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

/** The same video in another style. It counts as a change, and the version in the old style stays. */
async function restyle(p: Project, s: Style, videoId?: string | null) {
  const v = await videoWith(p.id, videoId);
  if (!v) throw new Problem(409, "There's no finished video to change yet.", "state");
  const last = lastPlan(v),
    rows = await db.asset.findMany({ where: { id: { in: parse<string[]>(v.assetIds, []) } } });
  if (!stylesFor(await pictured(rows, last?.plan.music.asset)).some((x) => x.id === s.id))
    throw new Problem(400, "That style needs a different kind of file than the one you uploaded.", "style");
  await db.$transaction(async (tx) => {
    const free = await tx.project.updateMany({ where: { id: p.id, state: "done" }, data: { state: "working" } });
    if (!free.count) return; // a second click
    await say(tx, p.id, "user", "text", s.name);
    if (last?.plan.music.asset) await save(tx, p.id, { ...briefOf(p), music: last.plan.music.asset });
    await again(tx, p, v, {
      styleId: s.id,
      cost: changeCost(changesSoFar(v.versions)),
      request: `Use the ${s.name} style`,
      reply: `Making it again in the ${s.name} style.`,
      note: `Change to ${v.title}`,
    });
  });
}

export async function chooseStyle(projectId: string, userId: string, styleId: string, videoId?: string | null) {
  const p = await own(projectId, userId),
    s = styles().get(styleId);
  if (!s || s.comingSoon) throw new Problem(400, "That style isn't available yet.", "style");
  if (p.state === "done") return restyle(p, s, videoId);
  if (!["styles", "ready", "asking", "thinking"].includes(p.state))
    throw new Problem(409, "This video is already being made.", "state");
  const assets = await mainAssets(p),
    files = await notes(assets);
  if (!stylesFor(files, p.mode).some((x) => x.id === styleId))
    throw new Problem(400, "That style needs a different kind of file than the one you uploaded.", "style");
  const hidden = files.some((f) => f.role === "talk") && !showsSpeaker(s);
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
      (n > 1
        ? `Great, I have everything I need. I'll make ${n} videos in the ${s.name} style.`
        : `Great, I have everything I need for the ${s.name} style.`) +
        (hidden ? " This style only uses your voice, so you won't be seen in the video." : ""),
      { cost, count: n, styleId, open: true },
    );
  });
}

/** Start the first render. The state change is the lock: a double click finds the project no longer ready. */
export async function make(projectId: string, userId: string) {
  const p = await own(projectId, userId),
    b = briefOf(p),
    assets = await mainAssets(p),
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
      const { before: _, ...known } = b,
        nb = later
          ? { ...emptyBrief(), description: text, round: fresh.map((a) => a.id), before: known, videoId }
          : { ...b, description: [b.description, text].filter(Boolean).join("\n"), queue: [] };
      await save(tx, projectId, nb, { state: "analysing", error: null });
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
  if (p.state === "working")
    await say(
      db,
      projectId,
      "assistant",
      "text",
      "Got it. I'll start on that as soon as the video being made is finished.",
    );
  await enqueue(db, projectId, "change", { videoId: v.id, request: text });
}

/** How many changes a video has had, for what the next one costs. */
export const changesSoFar = (versions: { request: string | null; renders: { state: string }[] }[]) =>
  versions.filter((v) => v.request && v.renders.some((r) => !["failed", "cancelled"].includes(r.state))).length;
export const nextChangeCost = (n: number) => changeCost(n);
export type { Question };
