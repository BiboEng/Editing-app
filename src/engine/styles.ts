// The styles on offer. Each lives in templates/<id>/ as style.json (what it is and its rules), style.css and style.js.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { StyleRules } from "./film";
import { TEMPLATES } from "./paths";
import { ASPECTS, BEDS, GRAPHIC_TYPES } from "./plan";

export const INPUTS = ["talking", "audio", "screen"] as const;
export type InputKind = (typeof INPUTS)[number];

const manifest = z.strictObject({
  id: z.string(),
  name: z.string(),
  group: z.enum(["On camera", "Podcast", "Faceless", "YouTube"]),
  /** One plain line for the gallery. */
  about: z.string().max(140),
  /** When to suggest it. Read by the AI. */
  fits: z.string().max(400),
  inputs: z.array(z.enum(INPUTS)).min(1),
  aspect: z.enum(ASPECTS),
  fonts: z.array(z.string()),
  accent: z.string(),
  variants: z.array(z.strictObject({ id: z.string(), name: z.string() })).default([]),
  /** Footage layers it draws: the speaker's picture, a soft copy of it, and a cutout for the listed scenes. */
  layers: z.strictObject({
    base: z.boolean(),
    soft: z.boolean().default(false),
    cut: z.enum(["head", "person"]).nullable().default(null),
    cutScenes: z.array(z.string()).nullable().default(null),
    portrait: z.boolean().default(false),
    /** With no talking picture, silent footage takes its place: filling the frame, or kept whole. */ backdrop: z
      .enum(["fill", "whole"])
      .nullable()
      .default(null),
  }),
  grade: z.string().nullable().default(null),
  music: z.enum(BEDS),
  musicUnder: z.number().default(17),
  assets: z.array(z.string()).default([]),
  icons: z.array(z.string()).default([]),
  scenes: z.record(
    z.string(),
    z.strictObject({
      use: z.string(),
      graphics: z.array(z.enum(GRAPHIC_TYPES)).default([]),
      needsGraphic: z.boolean().default(false),
      lead: z.string().nullable().default(null),
      key: z.string().nullable().default(null),
    }),
  ),
  defaultScene: z.string(),
  /** The spoken words are the headline, so a scene without a picture shows them large and needs nothing in its place. */
  wordsLead: z.boolean().default(false),
  minScene: z.number().default(1.2),
  maxScene: z.number().default(6),
  caption: z
    .strictObject({ words: z.number(), chars: z.number(), gap: z.number().optional() })
    .default({ words: 3, chars: 18 }),
  burns: z
    .strictObject({ max: z.number(), auto: z.number().default(0), clips: z.array(z.string()).optional() })
    .default({ max: 0, auto: 0 }),
  speed: z
    .strictObject({ natural: z.number().default(1), tight: z.number().default(1), fast: z.number().default(1.06) })
    .optional(),
  hold: z.number().default(0.5),
  /** How to plan a film in this style. Read by the AI. */
  guide: z.string(),
  /** Set when a style cannot be offered yet, with the reason shown to people. */
  comingSoon: z.string().nullable().default(null),
  /** Works best with a second clip, a screen recording and so on. */
  wants: z.string().nullable().default(null),
});
export type Style = z.infer<typeof manifest>;

/** False for styles that only use the voice: whoever is talking never appears. */
export const showsSpeaker = (s: Style) => s.layers.base || s.layers.soft || s.layers.portrait || !!s.layers.cut;

let all: Map<string, Style> | null = null;
export function styles(): Map<string, Style> {
  if (all && process.env.NODE_ENV === "production") return all;
  all = new Map();
  for (const d of readdirSync(TEMPLATES, { withFileTypes: true })) {
    const f = join(TEMPLATES, d.name, "style.json");
    if (!d.isDirectory() || d.name.startsWith("_") || !existsSync(f)) continue;
    const r = manifest.safeParse(JSON.parse(readFileSync(f, "utf8")));
    if (!r.success)
      throw new Error(
        `templates/${d.name}/style.json: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
      );
    if (r.data.id !== d.name) throw new Error(`templates/${d.name}/style.json: id is ${r.data.id}`);
    all.set(d.name, r.data);
  }
  return all;
}
export const style = (id: string) => {
  const s = styles().get(id);
  if (!s) throw new Error(`There is no style called ${id}`);
  return s;
};

export const rulesOf = (s: Style): StyleRules => ({
  id: s.id,
  scenes: Object.fromEntries(Object.entries(s.scenes).map(([k, v]) => [k, { graphics: v.graphics }])),
  defaultScene: s.defaultScene,
  minScene: s.minScene,
  maxScene: s.maxScene,
  caption: s.caption,
  burns: s.burns,
  hold: s.hold,
  ...(s.speed ? { speed: s.speed } : {}),
});
