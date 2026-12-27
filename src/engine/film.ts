// Plan + footage -> film: the exact list of shots, words, scenes and captions, in seconds of the finished video.
// Pure functions. Nothing here touches files.
import type { Box, FaceAt } from "./faces";
import { steadyFace } from "./faces";
import { type Aspect, type EditPlan, FPS, type Graphic, SIZES, type SpokenWord } from "./plan";
import type { Quiet } from "./sound";

export interface Asset {
  id: string;
  name: string;
  path: string;
  kind: "video" | "audio" | "script";
  w: number;
  h: number;
  fps: number;
  seconds: number;
  hasAudio: boolean;
  hdr: boolean;
  /** What it is used for: someone talking, a screen recording, other footage, or only a voice. */
  role: "talk" | "screen" | "broll" | "voice";
  faces: FaceAt[];
  quiet: Quiet[];
  /** How far the hair rises above the face, as a part of the face's height. */
  hair?: number | null;
  /** For drawn people only: a mask and an empty room with the same size and timing as the clip. */
  mask?: string;
  room?: string;
}

export interface StyleRules {
  id: string;
  /** Speech speed for each pace. */
  speed?: Partial<Record<EditPlan["pace"], number>>;
  scenes: Record<string, { graphics?: string[] }>;
  defaultScene: string;
  minScene?: number;
  maxScene?: number;
  caption?: { words: number; chars: number; gap?: number };
  burns?: { max: number; clips?: string[]; auto?: number };
  hold?: number;
}

export interface Shot {
  asset: string;
  from: number;
  to: number;
  s: number;
  e: number;
  jump: boolean;
  face: Box | null;
}
export interface FilmWord {
  i: number;
  text: string;
  s: number;
  e: number;
  key: boolean;
}
export interface TimedItem {
  text: string;
  icon: string | null;
  t: number;
}
export interface FilmScene {
  id: string;
  n: number;
  kind: string;
  s: number;
  e: number;
  lead: string | null;
  key: string | null;
  keyAt: number;
  leadAt: number;
  graphic: (Record<string, unknown> & { type: string }) | null;
  change: "burn" | "soft" | "cut";
  words: [number, number];
}
export interface CaptionLine {
  s: number;
  e: number;
  words: { t: string; s: number; e: number; key: boolean }[];
  scene: number;
}
export interface Burn {
  t: number;
  clip: string;
}

export interface Film {
  style: string;
  aspect: Aspect;
  w: number;
  h: number;
  fps: number;
  seconds: number;
  frames: number;
  speed: number;
  shots: Shot[];
  words: FilmWord[];
  scenes: FilmScene[];
  captions: CaptionLine[];
  burns: Burn[];
  jumps: number[];
}

export const frame = (t: number) => Math.round(t * FPS) / FPS;
const PACE = {
  natural: { max: 0.7, keep: 0.46, speed: 1 },
  tight: { max: 0.34, keep: 0.22, speed: 1.03 },
  fast: { max: 0.22, keep: 0.14, speed: 1.08 },
} as const;
const FILLER = /^(um+|uh+|erm?|hmm+|mm+|ah)[,.]?$/i;

/** Cut the kept words into shots. A shot ends in a pause, never inside a word. */
export function cutShots(plan: EditPlan, words: SpokenWord[], assets: Asset[], speed: number) {
  const pace = PACE[plan.pace],
    runs: { asset: string; words: SpokenWord[] }[] = [],
    used = new Set<number>();
  for (const k of plan.keep) {
    for (let i = Math.min(k.from, k.to); i <= Math.max(k.from, k.to); i++) {
      const w = words[i];
      if (!w || used.has(i)) continue;
      used.add(i);
      if (plan.pace !== "natural" && FILLER.test(w.text)) continue;
      const run = runs.at(-1),
        last = run?.words.at(-1);
      if (run && last && last.asset === w.asset && w.i === last.i + 1 && w.s - last.e <= pace.max) run.words.push(w);
      else runs.push({ asset: w.asset, words: [w] });
    }
  }
  const byId = new Map(assets.map((a) => [a.id, a]));
  const cuts = runs.map((r) => {
    const first = r.words[0]!,
      last = r.words.at(-1)!,
      before = words[first.i - 1],
      after = words[last.i + 1],
      a = byId.get(r.asset)!;
    const lo = before?.asset === r.asset ? before.e : 0,
      hi = after?.asset === r.asset ? after.s : a.seconds;
    // Room before and after the words, but never into a neighbour that was cut away.
    const from = Math.max(lo + Math.min(0.02, (first.s - lo) / 2), first.s - pace.keep * 0.42, 0),
      to = Math.min(hi - Math.min(0.02, (hi - last.e) / 2), last.e + pace.keep * 0.58, a.seconds);
    return { ...r, from: Math.min(from, first.s), to: Math.max(to, last.e), hi };
  });
  // Two pieces that touch in the source are one shot.
  const joined: typeof cuts = [];
  for (const c of cuts) {
    const p = joined.at(-1);
    if (p && p.asset === c.asset && c.from >= p.from && c.from - p.to < 0.05) {
      p.words.push(...c.words);
      p.to = Math.max(p.to, c.to);
      p.hi = c.hi;
    } else joined.push(c);
  }
  return { cuts: joined, speed };
}

const isWord = (at: number | null | undefined): at is number => typeof at === "number";

export function makeFilm(
  plan: EditPlan,
  input: { words: SpokenWord[]; assets: Asset[]; rules: StyleRules; aspect?: Aspect },
): Film {
  const { words, assets, rules } = input,
    aspect = input.aspect ?? plan.aspect,
    size = SIZES[aspect],
    speed = rules.speed?.[plan.pace] ?? PACE[plan.pace].speed,
    byId = new Map(assets.map((a) => [a.id, a]));
  const { cuts } = cutShots(plan, words, assets, speed);
  if (!cuts.length) throw new Error("The plan keeps no words.");
  // A short breath at the end so the last word is not clipped.
  const last = cuts.at(-1)!,
    hold = rules.hold ?? 0.5;
  last.to = Math.max(last.to, Math.min(last.to + hold * speed, last.hi - 0.02, byId.get(last.asset)!.seconds));

  const shots: Shot[] = [],
    film: FilmWord[] = [],
    fixes = new Map(plan.fixes.map((f) => [f.word, f.text])),
    keys = new Set(plan.keywords);
  let t = 0;
  for (const c of cuts) {
    const len = Math.max(1, Math.round(((c.to - c.from) / speed) * FPS)) / FPS,
      a = byId.get(c.asset)!,
      s = t;
    shots.push({
      asset: c.asset,
      from: +c.from.toFixed(4),
      to: +(c.from + len * speed).toFixed(4),
      s: frame(s),
      e: frame(s + len),
      jump: shots.length > 0,
      face: a.faces.length ? steadyFace(a.faces, c.from, c.to) : null,
    });
    for (const w of c.words)
      film.push({
        i: w.i,
        text: fixes.get(w.i) ?? w.text,
        s: +(s + (w.s - c.from) / speed).toFixed(3),
        e: +(s + (w.e - c.from) / speed).toFixed(3),
        key: keys.has(w.i),
      });
    t = frame(s + len);
  }
  const pad = Math.max(0, frame(film.at(-1)!.e + hold) - t),
    seconds = frame(t + pad),
    jumps = shots.slice(1).map((x) => x.s);

  const at = new Map(film.map((w, k) => [w.i, k]));
  /** The kept word at or after this one, as an index into the film's words. */
  const find = (i: number) => {
    const hit = at.get(i);
    if (hit !== undefined) return hit;
    let best = -1;
    film.forEach((w, k) => {
      if (w.i > i && (best < 0 || w.i < film[best]!.i)) best = k;
    });
    return best;
  };
  const startOf = (k: number) => {
    if (k <= 0) return 0;
    const w = film[k]!,
      p = film[k - 1]!,
      jump = jumps.find((j) => j >= p.e - 0.06 && j <= w.s + 0.04);
    return frame(jump ?? Math.max(p.e - 0.03, w.s - 0.14, 0));
  };

  const minScene = rules.minScene ?? 1.1,
    kinds = rules.scenes;
  let marks = plan.scenes
    .map((sc) => ({ sc, k: find(sc.at) }))
    .filter((m) => m.k >= 0)
    .sort((a, b) => a.k - b.k);
  marks = marks.filter((m, n) => m.k !== marks[n + 1]?.k);
  if (!marks.length)
    marks = [
      { sc: { kind: rules.defaultScene, at: film[0]!.i, lead: null, key: null, graphic: null, change: "auto" }, k: 0 },
    ];
  marks[0]!.k = 0;
  const timed = marks.map((m) => ({ ...m, s: startOf(m.k) }));
  // A scene too short to read is folded into the one before it.
  for (let n = 1; n < timed.length;) {
    const end = timed[n + 1]?.s ?? seconds;
    if (timed[n]!.s - timed[n - 1]!.s < minScene || end - timed[n]!.s < Math.min(minScene, 0.9)) timed.splice(n, 1);
    else n++;
  }
  const wordTime = (i: number | null | undefined, a: number, b: number) => {
    if (!isWord(i)) return null;
    const k = at.get(i);
    if (k === undefined) return null;
    const s = film[k]!.s;
    return s >= a - 0.25 && s <= b - 0.25 ? Math.max(a + 0.05, s) : null;
  };

  const scenes: FilmScene[] = timed.map((m, n) => {
    const s = n ? m.s : 0,
      e = timed[n + 1]?.s ?? seconds,
      sc = m.sc,
      kind = kinds[sc.kind] ? sc.kind : rules.defaultScene,
      lastK = (timed[n + 1]?.k ?? film.length) - 1,
      allowed = kinds[kind]?.graphics;
    const phrase = (txt: string | null, dflt: number) => {
      if (!txt) return dflt;
      const want = txt
        .toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, "")
        .split(/\s+/)[0];
      for (let k = m.k; k <= lastK; k++)
        if (film[k]!.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === want) return film[k]!.s;
      return dflt;
    };
    const leadAt = Math.min(phrase(sc.lead, s + 0.12), e - 0.6),
      keyAt = Math.min(phrase(sc.key, Math.max(leadAt + 0.25, s + 0.2)), Math.max(s + 0.2, e - 0.5));
    return {
      id: `s${n + 1}`,
      n,
      kind,
      s,
      e,
      lead: sc.lead,
      key: sc.key,
      leadAt: +Math.max(s, leadAt).toFixed(3),
      keyAt: +Math.max(s, keyAt).toFixed(3),
      graphic:
        sc.graphic && (!allowed || allowed.includes(sc.graphic.type)) ? timeGraphic(sc.graphic, s, e, wordTime) : null,
      change: n === 0 ? "cut" : sc.change === "burn" ? "burn" : "soft",
      words: [m.k, lastK],
    };
  });

  const burns = placeBurns(scenes, rules, plan);
  return {
    style: rules.id,
    aspect,
    w: size.w,
    h: size.h,
    fps: FPS,
    seconds,
    frames: Math.round(seconds * FPS),
    speed,
    shots,
    words: film,
    scenes,
    captions: captionLines(film, scenes, jumps, rules.caption),
    burns,
    jumps,
  };
}

/** Swap word numbers for seconds. Pieces without a usable word are spread over the first part of the scene, in order. */
function timeGraphic(
  g: Graphic,
  s: number,
  e: number,
  when: (i: number | null | undefined, a: number, b: number) => number | null,
): FilmScene["graphic"] {
  const spread = (n: number, ats: (number | null | undefined)[]) => {
    const span = Math.max(0.2, (e - s) * 0.62),
      out: number[] = [];
    for (let k = 0; k < n; k++) {
      const hit = when(ats[k], s, e),
        even = s + 0.18 + (span * k) / Math.max(1, n);
      out.push(+Math.max(hit ?? even, (out[k - 1] ?? s) + (k ? 0.12 : 0.05)).toFixed(3));
    }
    const over = out.at(-1)! - (e - 0.55);
    if (over > 0) return out.map((v, k) => +Math.max(s + 0.05 + 0.08 * k, v - over * ((k + 1) / n)).toFixed(3));
    return out;
  };
  const one = (a: number | null | undefined) => spread(1, [a])[0]!;
  switch (g.type) {
    case "list":
    case "window":
    case "steps":
    case "icons": {
      const items = g.type === "window" ? g.lines : g.items,
        t = spread(
          items.length,
          items.map((x) => x.at),
        );
      const timed = items.map((x, k) => ({ text: x.text, icon: x.icon, t: t[k]! }));
      return g.type === "window" ? { ...g, lines: timed, t: s } : { ...g, items: timed, t: s };
    }
    case "chat": {
      const t = spread(
        g.messages.length,
        g.messages.map((x) => x.at),
      );
      return { ...g, messages: g.messages.map((x, k) => ({ side: x.side, text: x.text, t: t[k]! })), t: s };
    }
    case "phone": {
      const t = spread(
        g.notes.length,
        g.notes.map((x) => x.at),
      );
      return { ...g, notes: g.notes.map((x, k) => ({ ...x, t: t[k]! })), t: s };
    }
    case "compare": {
      const t = spread(2, [g.left.at, g.right.at]);
      return { ...g, left: { ...g.left, t: t[0]! }, right: { ...g.right, t: t[1]! }, t: s };
    }
    case "clip":
      return { ...g, t: s };
    default:
      return { ...g, t: one(g.at) };
  }
}

/** Break the words into short caption lines at pauses, punctuation and scene changes. */
export function captionLines(
  words: FilmWord[],
  scenes: FilmScene[],
  jumps: number[],
  rule: StyleRules["caption"] = { words: 3, chars: 18 },
): CaptionLine[] {
  const lines: CaptionLine[] = [],
    gap = rule.gap ?? 0.42;
  let cur: FilmWord[] = [];
  const sceneAt = (t: number) => {
    let k = 0;
    scenes.forEach((s, n) => {
      if (t >= s.s - 0.02) k = n;
    });
    return k;
  };
  const flush = () => {
    if (!cur.length) return;
    lines.push({
      s: cur[0]!.s,
      e: cur.at(-1)!.e,
      words: cur.map((w) => ({ t: w.text, s: w.s, e: w.e, key: w.key })),
      scene: sceneAt(cur[0]!.s + 0.03),
    });
    cur = [];
  };
  words.forEach((w, k) => {
    const p = cur.at(-1);
    if (
      p &&
      (cur.length >= rule.words ||
        cur.map((x) => x.text).join(" ").length + 1 + w.text.length > rule.chars ||
        w.s - p.e > gap ||
        /[.?!,;:]$/.test(p.text) ||
        sceneAt(w.s + 0.03) !== sceneAt(p.s + 0.03))
    )
      flush();
    cur.push(w);
    if (k === words.length - 1) flush();
  });
  // One short word left alone reads better with its neighbour.
  for (let k = lines.length - 1; k > 0; k--) {
    const l = lines[k]!,
      p = lines[k - 1]!;
    if (
      l.words.length === 1 &&
      l.words[0]!.t.length <= 3 &&
      l.scene === p.scene &&
      l.s - p.e < 0.15 &&
      !/[.?!]$/.test(p.words.at(-1)!.t) &&
      p.words.length <= rule.words &&
      p.words.map((x) => x.t).join(" ").length + 1 + l.words[0]!.t.length <= rule.chars + 4
    ) {
      p.words.push(...l.words);
      p.e = l.e;
      lines.splice(k, 1);
    }
  }
  lines.forEach((l, k) => {
    const next = lines[k + 1],
      end = scenes[l.scene]?.e ?? Infinity;
    l.s = Math.max(0, l.s - 0.03);
    l.e = Math.min(next ? next.s - 0.03 : l.e + 0.5, l.e + 0.5, Math.max(end, l.e));
  });
  void jumps;
  return lines;
}

const BURN_CLIPS = ["burn-44", "burn-20", "burn-37", "burn-02", "burn-33", "burn-40", "burn-43"];
/** Burns sit on scene changes: the ones the plan asks for first, then a few at even spacing if the style wants them. */
function placeBurns(scenes: FilmScene[], rules: StyleRules, plan: EditPlan): Burn[] {
  const b = rules.burns;
  if (!b?.max) {
    for (const s of scenes) if (s.change === "burn") s.change = "soft";
    return [];
  }
  const clips = b.clips ?? BURN_CLIPS,
    turns = scenes.slice(1),
    want = turns.filter((s) => s.change === "burn").slice(0, b.max);
  const extra = Math.min(b.auto ?? 0, b.max) - want.length;
  if (extra > 0 && turns.length > 1) {
    const free = turns.filter((s) => s.change !== "burn");
    for (let k = 0; k < extra && free.length; k++) {
      const s = free[Math.floor(((k + 0.5) * free.length) / extra)]!;
      if (!want.includes(s) && want.every((w) => Math.abs(w.s - s.s) > 3)) want.push(s);
    }
  }
  want.sort((x, y) => x.s - y.s);
  for (const s of scenes) if (s.change === "burn" && !want.includes(s)) s.change = "soft";
  void plan;
  return want.slice(0, clips.length).map((s, k) => {
    s.change = "burn";
    return { t: s.s, clip: clips[k % clips.length]! };
  });
}
