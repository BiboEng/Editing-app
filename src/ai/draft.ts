// The AI writes a short, forgiving form of the plan. This turns it into the strict one, or says what is wrong.
import { z } from "zod";
import { checkPlan, type EditPlan, type Graphic, type SpokenWord, type Aspect, defaultPlan } from "@/engine/plan";
import type { Style } from "@/engine/styles";
import { inventedNumbers, numbersIn, plain } from "./ground";

const num = z.coerce.number();
export const draftSchema = z.object({
  title: z.string().trim().min(1).optional(),
  keep: z.array(z.union([z.tuple([num, num]), z.object({ from: num, to: num })])).min(1),
  pace: z.enum(["natural", "tight", "fast"]).optional(),
  scenes: z
    .array(
      z.object({
        kind: z.string(),
        at: num,
        lead: z.string().nullish(),
        key: z.string().nullish(),
        graphic: z.record(z.string(), z.unknown()).nullish(),
        change: z.string().nullish(),
      }),
    )
    .min(1),
  keywords: z.array(num).optional(),
  fixes: z.array(z.union([z.tuple([num, z.string()]), z.object({ word: num, text: z.string() })])).optional(),
  captions: z.boolean().optional(),
  upper: z.boolean().optional(),
  accent: z.string().nullish(),
  variant: z.string().nullish(),
  music: z.string().nullish(),
  sounds: z.boolean().optional(),
});
export type Draft = z.infer<typeof draftSchema>;

type Loose = Record<string, unknown>;
const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v)
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return null;
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : cut).replace(/[,;:\s-]+$/, "");
};
const int = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
const real = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[,\s$€£%]/g, "")) : Number(v);
  return v !== null && v !== undefined && Number.isFinite(n) ? n : null;
};
const arr = (v: unknown): Loose[] =>
  Array.isArray(v) ? v.map((x) => (typeof x === "object" && x ? (x as Loose) : { text: x })) : [];
const some = <T>(a: (T | null)[], max: number) => a.filter((x): x is T => x !== null).slice(0, max);
const items = (v: unknown, max: number, len = 70) =>
  some(
    arr(v).map((x) => {
      const text = str(x.text ?? x.label ?? x.title ?? x.name, len);
      return text ? { text, icon: str(x.icon ?? x.logo, 40), at: int(x.at) } : null;
    }),
    max,
  );

/** Fill in what was left out of a graphic. Null when there is not enough to draw. */
export function fillGraphic(g: Loose | null | undefined): Graphic | null {
  if (!g || typeof g !== "object") return null;
  const at = int(g.at),
    title = str(g.title, 48);
  switch (g.type) {
    case "list": {
      const x = items(g.items, 6);
      return x.length ? { type: "list", title, items: x } : null;
    }
    case "steps": {
      const x = items(g.items ?? g.steps, 5);
      return x.length > 1 ? { type: "steps", items: x } : null;
    }
    case "icons": {
      const x = items(g.items ?? g.icons, 6, 40);
      return x.length ? { type: "icons", items: x } : null;
    }
    case "number": {
      const value = real(g.value),
        label = str(g.label ?? g.title, 48);
      return value !== null && label
        ? { type: "number", value, from: real(g.from), prefix: str(g.prefix, 4), suffix: str(g.suffix, 10), label, at }
        : null;
    }
    case "chart": {
      const p = some(
        arr(g.points ?? g.bars).map((x) => {
          const label = str(x.label ?? x.name, 18),
            value = real(x.value);
          return label && value !== null ? { label, value } : null;
        }),
        6,
      );
      return p.length > 1 ? { type: "chart", shape: g.shape === "line" ? "line" : "bars", title, points: p, at } : null;
    }
    case "compare": {
      const side = (v: unknown) => {
          const s = (v ?? {}) as Loose,
            t = str(s.title ?? s.label, 32);
          return t
            ? {
                title: t,
                lines: some(
                  (Array.isArray(s.lines) ? s.lines : []).map((l) => str(l, 48)),
                  3,
                ),
                at: int(s.at),
              }
            : null;
        },
        left = side(g.left),
        right = side(g.right);
      return left && right ? { type: "compare", left, right } : null;
    }
    case "chat": {
      const m = some(
        arr(g.messages).map((x) => {
          const text = str(x.text, 110);
          return text
            ? {
                side: x.side === "right" || x.from === "me" ? ("right" as const) : ("left" as const),
                text,
                at: int(x.at),
              }
            : null;
        }),
        5,
      );
      return m.length ? { type: "chat", name: str(g.name, 28), messages: m } : null;
    }
    case "window": {
      const l = items(g.lines ?? g.items, 6);
      return l.length
        ? {
            type: "window",
            app: (["browser", "app", "terminal", "notes"] as const).find((a) => a === g.app) ?? "app",
            title: title ?? "Window",
            lines: l,
            button: str(g.button, 24),
          }
        : null;
    }
    case "phone": {
      const n = some(
        arr(g.notes ?? g.items).map((x) => {
          const t = str(x.title ?? x.text, 40);
          return t
            ? {
                app: str(x.app, 20) ?? "Messages",
                title: t,
                text: x.title ? str(x.text, 70) : null,
                icon: str(x.icon, 40),
                at: int(x.at),
              }
            : null;
        }),
        4,
      );
      return n.length ? { type: "phone", notes: n } : null;
    }
    case "quote": {
      const text = str(g.text, 150);
      return text ? { type: "quote", text, by: str(g.by, 40), at } : null;
    }
    case "clip": {
      const asset = str(g.asset, 40);
      return asset
        ? { type: "clip", asset, start: Math.max(0, real(g.start) ?? 0), caption: str(g.caption ?? g.title, 48) }
        : null;
    }
    case "word": {
      const text = str(g.text, 26);
      return text ? { type: "word", text, at } : null;
    }
    default:
      return null;
  }
}

export interface PlanContext {
  style: Style;
  aspect: Aspect;
  words: SpokenWord[];
  assets: { id: string; seconds: number; kind: string }[];
  said: string;
  script: string[] | null;
  accent?: string | null;
  captionSize?: number;
}

/** Draft -> strict plan. Never throws: anything unusable is left out. */
export function toPlan(d: Draft, c: PlanContext): EditPlan {
  const last = c.words.length - 1,
    w = (n: number) => Math.min(last, Math.max(0, Math.round(n))),
    base = defaultPlan(c.style.id, c.aspect, last),
    hex = (v: string | null | undefined) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const plan: EditPlan = {
    ...base,
    title: str(d.title, 80) ?? base.title,
    script: c.script,
    pace: d.pace ?? "tight",
    keep: d.keep
      .map((k) => (Array.isArray(k) ? { from: w(k[0]), to: w(k[1]) } : { from: w(k.from), to: w(k.to) }))
      .map((k) => (k.from <= k.to ? k : { from: k.to, to: k.from }))
      .slice(0, 80),
    scenes: d.scenes.slice(0, 40).map((s) => ({
      kind: str(s.kind, 24) ?? c.style.defaultScene,
      at: w(s.at),
      lead: str(s.lead, 60),
      key: str(s.key, 34),
      graphic: fillGraphic(s.graphic),
      change: s.change === "burn" ? ("burn" as const) : s.change === "soft" ? ("soft" as const) : ("auto" as const),
    })),
    keywords: [...new Set((d.keywords ?? []).map(w))].slice(0, 60),
    fixes: some(
      (d.fixes ?? []).map((f) => {
        const [word, t] = Array.isArray(f) ? f : [f.word, f.text],
          text = str(t, 40);
        return text ? { word: w(word), text } : null;
      }),
      40,
    ),
    captions: { on: d.captions ?? true, size: c.captionSize ?? 1, place: "auto", upper: d.upper ?? false },
    look: {
      accent: hex(d.accent) ?? hex(c.accent),
      variant: c.style.variants.some((v) => v.id === d.variant) ? d.variant! : null,
    },
    music: {
      bed:
        (["none", "upbeat", "calm", "steady", "warm-pulse"] as const).find((b) => b === d.music) ??
        (d.music === null ? "none" : c.style.music),
      level: 1,
    },
    sounds: { on: d.sounds ?? true, level: 1 },
  };
  return plan;
}

const shownText = (g: Graphic): string =>
  JSON.stringify(g, (k, v) =>
    ["at", "icon", "asset", "start", "type", "app", "shape", "side"].includes(k) ? undefined : v,
  );

/** What is wrong with a plan, in words the AI can act on. */
export function planProblems(plan: EditPlan, c: PlanContext): string[] {
  const out: string[] = [],
    check = checkPlan(plan);
  if (!check.ok) out.push(...check.problems.map((p) => `${p.path}: ${p.message}`));
  const said = numbersIn(c.said),
    kept = plan.keep.reduce((n, k) => n + k.to - k.from + 1, 0),
    kinds = Object.keys(c.style.scenes),
    spoken = ` ${plain(c.said)} `;
  if (kept < Math.min(6, c.words.length)) out.push("keep: hardly any words are kept");
  const inKeep = (i: number) => plan.keep.some((k) => i >= k.from && i <= k.to);
  const starts = plan.scenes.map((s) => c.words[s.at]?.s ?? 0);
  plan.scenes.forEach((s, n) => {
    const name = `scene ${n + 1} (at ${s.at})`,
      rule = c.style.scenes[s.kind];
    if (!rule) {
      out.push(`${name}: this style has no "${s.kind}" scene. Use ${kinds.join(", ")}`);
      return;
    }
    if (!inKeep(s.at)) out.push(`${name}: word ${s.at} is cut away. Start scenes on kept words`);
    if (s.graphic && !rule.graphics.includes(s.graphic.type))
      out.push(
        `${name}: "${s.kind}" cannot show a ${s.graphic.type}. It can show: ${rule.graphics.join(", ") || "no graphic"}`,
      );
    if (rule.needsGraphic && !s.graphic && !s.key) out.push(`${name}: "${s.kind}" needs a graphic`);
    if (s.graphic?.type === "clip") {
      const g = s.graphic;
      const a = c.assets.find((x) => x.id === g.asset && x.kind === "video");
      if (!a) out.push(`${name}: there is no video file "${g.asset}"`);
    }
    const bad = inventedNumbers(`${s.lead ?? ""} ${s.key ?? ""} ${s.graphic ? shownText(s.graphic) : ""}`, said, 6);
    if (bad.length) out.push(`${name}: ${bad.join(", ")} was never said. Only show numbers from the transcript`);
    if (
      s.key &&
      !plain(s.key)
        .split(" ")
        .some((q) => q.length > 2 && spoken.includes(` ${q} `))
    )
      out.push(`${name}: the key "${s.key}" was never said. Use the speaker's own words`);
    const next = starts[n + 1];
    if (
      next !== undefined &&
      next - starts[n]! > c.style.maxScene * 1.8 &&
      c.words[s.at]?.asset === c.words[plan.scenes[n + 1]!.at]?.asset
    )
      out.push(
        `${name}: lasts about ${(next - starts[n]!).toFixed(0)}s. Add a scene in the middle (${c.style.maxScene}s is the longest)`,
      );
  });
  return out.slice(0, 14);
}

/** Footage without speech that no scene shows, when the style is able to show it. */
export function unseen(plan: EditPlan, c: PlanContext) {
  if (!Object.values(c.style.scenes).some((s) => s.graphics.includes("clip"))) return [];
  return c.assets.filter(
    (a) =>
      a.kind === "video" &&
      !c.words.some((w) => w.asset === a.id) &&
      !plan.scenes.some((s) => s.graphic?.type === "clip" && s.graphic.asset === a.id),
  );
}

/** Give every such file a scene, so nobody joins two files and gets a video of one. The longest scenes go first. */
export function showAll(plan: EditPlan, c: PlanContext): EditPlan {
  const clipKind = Object.entries(c.style.scenes).find(([, s]) => s.graphics.includes("clip"))?.[0],
    scenes = plan.scenes.map((s) => ({ ...s })),
    long = (n: number) =>
      (c.words[(scenes[n + 1]?.at ?? c.words.length) - 1]?.e ?? 0) - (c.words[scenes[n]!.at]?.s ?? 0),
    free = scenes
      .map((s, n) => ({ s, n, long: long(n) }))
      .filter((x) => x.s.graphic?.type !== "clip")
      // The opening is kept for the speaker unless it is all there is.
      .sort((a, b) => Number(a.n === 0) - Number(b.n === 0) || b.long - a.long);
  for (const a of unseen(plan, c)) {
    const to = free.shift();
    if (!to || !clipKind) break;
    if (!c.style.scenes[to.s.kind]!.graphics.includes("clip")) to.s.kind = clipKind;
    to.s.graphic = { type: "clip", asset: a.id, start: 0, caption: null };
  }
  const next = checkPlan({ ...plan, scenes });
  return next.ok ? next.plan : plan;
}

/** A picture for a scene that lost its own: the words being said in it, which are always true. */
function wordsAsPicture(types: readonly string[], words: SpokenWord[]): Graphic | null {
  if (!words.length) return null;
  const at = words[0]!.i;
  const line = (max: number) => {
    let t = "";
    for (const w of words) {
      const next = `${t} ${w.text}`.trim();
      if (next.length > max) break;
      t = next;
      if (/[.?!]$/.test(w.text)) break;
    }
    return (t || words[0]!.text.slice(0, max)).replace(/[.,;:]$/, "");
  };
  if (types.includes("quote")) return { type: "quote", text: line(110), by: null, at };
  if (types.includes("word")) return { type: "word", text: line(26), at };
  if (types.includes("list")) return { type: "list", title: null, items: [{ text: line(44), icon: null, at }] };
  return null;
}

/** Last repairs without the AI, so one bad scene never costs someone their video. */
export function repair(plan: EditPlan, c: PlanContext): EditPlan {
  const said = numbersIn(c.said),
    spoken = ` ${plain(c.said)} `,
    scenes = plan.scenes.map((s) => {
      const kind = c.style.scenes[s.kind] ? s.kind : c.style.defaultScene,
        rule = c.style.scenes[kind]!;
      let g = s.graphic;
      if (g && (!rule.graphics.includes(g.type) || inventedNumbers(shownText(g), said, 6).length)) g = null;
      if (g?.type === "clip") {
        const id = g.asset;
        if (!c.assets.some((a) => a.id === id && a.kind === "video")) g = null;
      }
      const ok = (t: string | null) =>
        t &&
        !inventedNumbers(t, said, 6).length &&
        plain(t)
          .split(" ")
          .some((q) => spoken.includes(` ${q} `))
          ? t
          : null;
      return { ...s, kind, graphic: g, lead: ok(s.lead), key: ok(s.key) };
    });
  // No scene may run far past what the style allows: long ones are split at the next sentence.
  const out: typeof scenes = [];
  const inKeep = (i: number) => plan.keep.some((k) => i >= k.from && i <= k.to);
  scenes
    .sort((a, b) => a.at - b.at)
    .forEach((s, n) => {
      out.push(s);
      const end = scenes[n + 1]?.at ?? c.words.length;
      let from = s.at;
      for (let i = s.at + 1; i < end; i++) {
        const a = c.words[from],
          w = c.words[i],
          p = c.words[i - 1];
        if (!a || !w || !p || !inKeep(i)) continue;
        if (w.s - a.s > c.style.maxScene && /[.?!]$/.test(p.text) && (c.words[end - 1]?.e ?? 0) - w.s > 1.6) {
          out.push({ kind: c.style.defaultScene, at: i, lead: null, key: null, graphic: null, change: "auto" });
          from = i;
        }
      }
    });
  // A scene that needs a picture and has none becomes the plain scene, or shows the words themselves.
  const plainScene = c.style.scenes[c.style.defaultScene]!;
  out.forEach((s, n) => {
    if (s.graphic || s.key || !c.style.scenes[s.kind]!.needsGraphic) return;
    if (!plainScene.needsGraphic) {
      s.kind = c.style.defaultScene;
      return;
    }
    const end = out[n + 1]?.at ?? c.words.length;
    s.graphic = wordsAsPicture(
      c.style.scenes[s.kind]!.graphics,
      c.words.filter((w) => w.i >= s.at && w.i < end && inKeep(w.i)),
    );
  });
  const fixed = { ...plan, scenes: out.slice(0, 40) },
    check = checkPlan(fixed);
  return check.ok
    ? check.plan
    : {
        ...defaultPlan(c.style.id, c.aspect, c.words.length - 1),
        keep: plan.keep,
        title: plan.title,
        script: plan.script,
      };
}
