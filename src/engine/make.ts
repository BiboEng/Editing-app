// One finished video from a plan: cut, cut out, check, mix, draw, join, verify. Used by the worker and by the scripts.
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { cutVoice, mixSound, type SoundCue } from "./audio";
import { checkFilm, checkTimes } from "./browser";
import { compose, type Media } from "./compose";
import { ffmpeg, ffprobeJson } from "./ff";
import { type Asset, type Film, makeFilm } from "./film";
import { cutGiven, cutOut, emptyRoom, mergeWindows } from "./matte";
import { cutBackdrop, cutBase, cutClip, isLight, mainFace, softCopy, still } from "./picture";
import { type Aspect, type EditPlan, SIZES, type SpokenWord } from "./plan";
import { drawFilm } from "./render";
import { rulesOf, style as findStyle } from "./styles";

export type Stage = "cutting" | "cutout" | "building" | "sound" | "drawing" | "finishing";
export interface MakeResult {
  file: string;
  film: Film;
  seconds: number;
  bytes: number;
  ms: Record<string, number>;
  notes: string[];
}
export interface MakeOptions {
  plan: EditPlan;
  words: SpokenWord[];
  assets: Asset[];
  /** The uploaded file named in plan.music.asset. */
  music?: string | null;
  aspect?: Aspect;
  work: string;
  out: string;
  signal?: AbortSignal;
  workers?: number;
  quality?: "draft" | "standard" | "high";
  onStage?: (stage: Stage, fraction: number) => void;
  /** Stop before the slow render, with everything ready to photograph these moments. For the checks: people are only cut out around them. */
  stillsAt?: (film: Film) => number[];
}

export async function makeVideo(o: MakeOptions): Promise<MakeResult> {
  const { plan, words, assets, work, signal } = o,
    st = findStyle(plan.style),
    aspect = o.aspect ?? plan.aspect,
    ms: Record<string, number> = {},
    notes: string[] = [];
  const say = (s: Stage, f = 0) => o.onStage?.(s, Math.min(1, f)),
    clock = async <T>(name: string, fn: () => Promise<T>) => {
      signal?.throwIfAborted();
      const t = Date.now();
      const r = await fn();
      ms[name] = (ms[name] ?? 0) + Date.now() - t;
      return r;
    };
  if (plan.music.asset && !o.music) throw new Error("The music file for this video is gone.");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(join(work, "film"), { recursive: true });
  const film = makeFilm(plan, { words, assets, rules: rulesOf(st), aspect }),
    by = new Map(assets.map((a) => [a.id, a])),
    pictures = film.shots.some((s) => by.get(s.asset)?.kind === "video"),
    footage = assets.filter((a) => a.kind === "video");

  say("cutting");
  const [base, voice] = await clock("cut", () =>
    Promise.all([
      pictures && (st.layers.base || st.layers.soft || st.layers.cut)
        ? cutBase(film, assets, work, { signal, grade: st.grade, onProgress: (f) => say("cutting", f * 0.9) })
        : !pictures && st.layers.backdrop && footage.length
          ? cutBackdrop(film, footage, work, {
              whole: st.layers.backdrop === "whole",
              signal,
              grade: st.grade,
              onProgress: (f) => say("cutting", f * 0.9),
            })
          : null,
      cutVoice(film, assets, work, { signal }),
    ]),
  );
  const media: Media = {
    base,
    soft: null,
    room: null,
    portrait: null,
    cut: null,
    clips: {},
    face: base ? mainFace(base, film.shots) : null,
    light: base ? await isLight(base, { signal }) : false,
    hair: Math.max(0, ...film.shots.map((s) => by.get(s.asset)?.hair ?? 0.34)),
  };
  await clock("cut", async () => {
    if (base && st.layers.soft && !st.layers.cut) media.soft = await softCopy(base, film, work, { signal });
    if (base && st.layers.portrait && media.face) {
      const f = media.face,
        q = Math.min(base.w, base.h, f.h * 2.3),
        x = Math.min(base.w - q, Math.max(0, f.x + f.w / 2 - q / 2)),
        y = Math.min(base.h - q, Math.max(0, f.y + f.h * 0.52 - q / 2));
      media.portrait = join(work, "portrait.jpg");
      await still(
        base,
        film.seconds * 0.4,
        media.portrait,
        `crop=${Math.floor(q)}:${Math.floor(q)}:${Math.floor(x)}:${Math.floor(y)},scale=700:700`,
      );
    }
    for (const s of film.scenes) {
      const g = s.graphic as { type: string; asset?: string; start?: number } | null;
      if (g?.type !== "clip") continue;
      const a = by.get(g.asset ?? "");
      if (!a || a.kind !== "video") {
        s.graphic = null;
        notes.push("A clip in the plan is no longer there, so its scene plays without it.");
        continue;
      }
      media.clips[s.id] = {
        ...(await cutClip(a, g.start ?? 0, s.e - s.s + 0.1, SIZES[aspect], join(work, `clip-${s.id}.mp4`), { signal })),
        s: s.s,
        e: s.e,
      };
    }
  });
  if (base && st.layers.cut) {
    say("cutout");
    const wins = o.stillsAt
      ? mergeWindows(
          o.stillsAt(film).map((t) => ({ s: t - 0.14, e: t + 0.12 })),
          film.seconds,
          0,
        )
      : mergeWindows(
          film.scenes
            .filter((s) => !st.layers.cutScenes || st.layers.cutScenes.includes(s.kind))
            .map((s) => ({ s: s.s - 0.7, e: s.e + 0.7 })),
          film.seconds,
        );
    const own = film.shots.every((s) => by.get(s.asset)?.mask && by.get(s.asset)?.room),
      as = async (k: "mask" | "room") => {
        const d = join(work, k);
        mkdirSync(d, { recursive: true });
        return cutBase(
          film,
          assets.map((a) => (a[k] ? { ...a, path: a[k]!, hdr: false } : a)),
          d,
          { signal },
        );
      };
    if (wins.length && own)
      await clock("cutout", async () => {
        const [m, r] = await Promise.all([as("mask"), as("room")]),
          file = join(work, "room.jpg");
        await still(r, 0.1, file, "null");
        media.room = { file, w: base.w, h: base.h };
        media.cut = await cutGiven(base, m, wins, st.layers.cut!, work, { signal });
      });
    if (wins.length && !own) media.room = await clock("cutout", () => emptyRoom(base, film.seconds, work, { signal }));
    if (wins.length && !own)
      media.cut = await clock("cutout", () =>
        cutOut(base, wins, st.layers.cut!, work, { signal, onFrame: (d, n) => say("cutout", d / n) }),
      );
  }

  say("building");
  const dir = join(work, "film");
  compose(dir, film, plan, st, media);
  const times = checkTimes(film);
  if (o.stillsAt) mkdirSync(join(work, "stills"), { recursive: true });
  const check = await clock("check", () => checkFilm(dir, times, { w: film.w, h: film.h }));
  notes.push(...check.problems);

  say("sound");
  const sound = await clock("sound", () =>
    mixSound(film, plan, voice, check.cues as SoundCue[], work, {
      signal,
      musicUnder: st.musicUnder,
      own: plan.music.asset ? o.music : null,
    }),
  );
  if (o.stillsAt) return { file: "", film, seconds: film.seconds, bytes: 0, ms, notes };

  say("drawing");
  const silent = join(work, "picture.mp4");
  await clock("draw", async () => {
    try {
      await drawFilm({
        dir,
        out: silent,
        workers: o.workers,
        quality: o.quality,
        signal,
        onProgress: (f) => say("drawing", f),
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      notes.push(`First render attempt failed: ${String((e as Error).message).slice(0, 160)}`);
      await drawFilm({
        dir,
        out: silent,
        workers: 1,
        quality: o.quality,
        signal,
        onProgress: (f) => say("drawing", f),
      });
    }
  });

  say("finishing");
  await clock("finish", async () => {
    const tmp = join(work, "final.mp4");
    await ffmpeg(
      [
        "-i",
        silent,
        "-i",
        sound,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c",
        "copy",
        "-t",
        film.seconds.toFixed(3),
        "-movflags",
        "+faststart",
        "-metadata",
        `title=${plan.title}`,
        tmp,
      ],
      { signal, timeout: 120 },
    );
    await verify(tmp, film);
    mkdirSync(join(o.out, ".."), { recursive: true });
    copyFileSync(tmp, o.out);
  });
  return { file: o.out, film, seconds: film.seconds, bytes: statSync(o.out).size, ms, notes };
}

/** The finished file must be the right size and length, with sound, before anyone is charged for it. */
async function verify(file: string, film: Film) {
  if (!existsSync(file) || statSync(file).size < 10_000) throw new Error("The finished video is empty.");
  const p = await ffprobeJson<{
      format: { duration: string };
      streams: { codec_type: string; width?: number; height?: number }[];
    }>(["-show_format", "-show_streams", file]),
    v = p.streams.find((s) => s.codec_type === "video");
  if (!v || v.width !== film.w || v.height !== film.h) throw new Error("The finished video has the wrong shape.");
  if (!p.streams.some((s) => s.codec_type === "audio")) throw new Error("The finished video has no sound.");
  if (Math.abs(Number(p.format.duration) - film.seconds) > 0.35)
    throw new Error(
      `The finished video is ${Number(p.format.duration).toFixed(2)}s instead of ${film.seconds.toFixed(2)}s.`,
    );
}
