// The edit plan: the one JSON document that controls a video.
//
// The AI writes it, this file checks it, the change requests edit it, and every render reads it. Times never
// appear here. Everything points at a spoken word by its number, so a plan stays right when the cut changes.
import { z } from "zod";

export const ASPECTS = ["9:16", "1:1", "16:9"] as const;
export type Aspect = (typeof ASPECTS)[number];
export const SIZES: Record<Aspect, { w: number; h: number; slug: string }> = {
  "9:16": { w: 1080, h: 1920, slug: "vertical" },
  "1:1": { w: 1080, h: 1080, slug: "square" },
  "16:9": { w: 1920, h: 1080, slug: "wide" },
};
export const FPS = 30;

export const BEDS = ["none", "upbeat", "calm", "steady", "warm-pulse"] as const;
export const GRAPHIC_TYPES = [
  "list",
  "number",
  "chart",
  "compare",
  "chat",
  "window",
  "phone",
  "steps",
  "icons",
  "quote",
  "clip",
  "word",
] as const;
export type GraphicType = (typeof GRAPHIC_TYPES)[number];

const text = (max: number) => z.string().trim().min(1).max(max);
const maybe = <T extends z.ZodType>(t: T) => t.nullable();
/** The number of a spoken word in the transcript. */
const word = z.number().int().min(0);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour like #2f6fe0");

const item = z.strictObject({ text: text(70), icon: maybe(text(40)), at: maybe(word) });
export type Item = z.infer<typeof item>;

export const graphicSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("list"), title: maybe(text(48)), items: z.array(item).min(1).max(6) }),
  z.strictObject({
    type: z.literal("number"),
    value: z.number(),
    from: maybe(z.number()),
    prefix: maybe(text(4)),
    suffix: maybe(text(10)),
    label: text(48),
    at: maybe(word),
  }),
  z.strictObject({
    type: z.literal("chart"),
    shape: z.enum(["line", "bars"]),
    title: maybe(text(48)),
    points: z
      .array(z.strictObject({ label: text(18), value: z.number() }))
      .min(2)
      .max(6),
    at: maybe(word),
  }),
  z.strictObject({
    type: z.literal("compare"),
    left: z.strictObject({ title: text(32), lines: z.array(text(48)).max(3), at: maybe(word) }),
    right: z.strictObject({ title: text(32), lines: z.array(text(48)).max(3), at: maybe(word) }),
  }),
  z.strictObject({
    type: z.literal("chat"),
    name: maybe(text(28)),
    messages: z
      .array(z.strictObject({ side: z.enum(["left", "right"]), text: text(110), at: maybe(word) }))
      .min(1)
      .max(5),
  }),
  z.strictObject({
    type: z.literal("window"),
    app: z.enum(["browser", "app", "terminal", "notes"]),
    title: text(48),
    lines: z.array(item).min(1).max(6),
    button: maybe(text(24)),
  }),
  z.strictObject({
    type: z.literal("phone"),
    notes: z
      .array(
        z.strictObject({
          app: text(20),
          title: text(40),
          text: maybe(text(70)),
          icon: maybe(text(40)),
          at: maybe(word),
        }),
      )
      .min(1)
      .max(4),
  }),
  z.strictObject({ type: z.literal("steps"), items: z.array(item).min(2).max(5) }),
  z.strictObject({ type: z.literal("icons"), items: z.array(item).min(1).max(6) }),
  z.strictObject({ type: z.literal("quote"), text: text(150), by: maybe(text(40)), at: maybe(word) }),
  z.strictObject({ type: z.literal("clip"), asset: text(40), start: z.number().min(0), caption: maybe(text(48)) }),
  z.strictObject({ type: z.literal("word"), text: text(26), at: maybe(word) }),
]);
export type Graphic = z.infer<typeof graphicSchema>;

export const sceneSchema = z.strictObject({
  /** Which of the style's scenes this is. Checked against the style. */
  kind: text(24),
  /** The word it starts on. It lasts until the next scene starts. */
  at: word,
  /** The small line and the big line, in the speaker's words. */
  lead: maybe(text(60)),
  key: maybe(text(34)),
  graphic: maybe(graphicSchema),
  change: z.enum(["auto", "burn", "soft"]),
});
export type Scene = z.infer<typeof sceneSchema>;

export const planSchema = z.strictObject({
  v: z.literal(1),
  style: text(40),
  aspect: z.enum(ASPECTS),
  title: text(80),
  /** On-screen lines for footage nobody speaks in. The words are then numbered from these lines. */
  script: maybe(z.array(text(120)).min(1).max(24)),
  /** Ranges of words to keep, first and last word included, in the order they play. */
  keep: z
    .array(z.strictObject({ from: word, to: word }))
    .min(1)
    .max(80),
  /** How hard pauses are trimmed. */
  pace: z.enum(["natural", "tight", "fast"]),
  scenes: z.array(sceneSchema).min(1).max(40),
  /** Words that get the emphasis treatment in captions. */
  keywords: z.array(word).max(60),
  /** Spelling fixes for names the listener misheard. */
  fixes: z.array(z.strictObject({ word, text: text(40) })).max(40),
  captions: z.strictObject({
    on: z.boolean(),
    size: z.number().min(0.6).max(1.8),
    place: z.enum(["auto", "top", "middle", "bottom"]),
    upper: z.boolean(),
  }),
  look: z.strictObject({ accent: maybe(hex), variant: maybe(text(24)) }),
  /** `asset` is an uploaded file whose sound plays under the video. It takes the place of the bed. */
  music: z.strictObject({
    bed: z.enum(BEDS),
    level: z.number().min(0).max(1.5),
    asset: maybe(text(40)).default(null),
  }),
  sounds: z.strictObject({ on: z.boolean(), level: z.number().min(0).max(1.5) }),
});
export type EditPlan = z.infer<typeof planSchema>;

/** The words of every uploaded file with speech, in one numbered list. */
export interface SpokenWord {
  i: number;
  asset: string;
  text: string;
  s: number;
  e: number;
}

export interface PlanProblem {
  path: string;
  message: string;
}
export type PlanCheck = { ok: true; plan: EditPlan } | { ok: false; problems: PlanProblem[] };

export function checkPlan(raw: unknown): PlanCheck {
  const r = planSchema.safeParse(raw);
  if (r.success) return { ok: true, plan: r.data };
  return {
    ok: false,
    problems: r.error.issues.slice(0, 20).map((i) => ({ path: i.path.join("."), message: i.message })),
  };
}

/** A plan as it was saved. Plans from before a field existed get its usual value. */
export function readPlan(json: string): EditPlan {
  const p = JSON.parse(json) as EditPlan;
  p.music.asset ??= null;
  return p;
}

export const defaultPlan = (style: string, aspect: Aspect, lastWord: number): EditPlan => ({
  v: 1,
  style,
  aspect,
  title: "My video",
  script: null,
  keep: [{ from: 0, to: lastWord }],
  pace: "tight",
  scenes: [{ kind: "auto", at: 0, lead: null, key: null, graphic: null, change: "auto" }],
  keywords: [],
  fixes: [],
  captions: { on: true, size: 1, place: "auto", upper: false },
  look: { accent: null, variant: null },
  music: { bed: "none", level: 1, asset: null },
  sounds: { on: true, level: 1 },
});

/** Reading time for lines nobody says out loud: about 2.7 words a second and a short stop after each line. */
export const SCRIPT = "script";
export function scriptWords(lines: string[]): { words: SpokenWord[]; seconds: number } {
  const words: SpokenWord[] = [];
  let t = 0.25;
  for (const line of lines) {
    for (const w of line.trim().split(/\s+/)) {
      const d = 0.2 + Math.min(12, w.length) * 0.03;
      words.push({ i: words.length, asset: SCRIPT, text: w, s: +t.toFixed(3), e: +(t + d).toFixed(3) });
      t += d + 0.03;
    }
    t += 0.55;
  }
  return { words, seconds: t + 0.4 };
}
