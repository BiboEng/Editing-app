// The plan is the only thing the AI can control. Whatever it writes, the film has to come out whole.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { draftSchema, type PlanContext, planProblems, repair, showAll, toPlan, unseen } from "@/ai/draft";
import { inventedNumbers, numbersIn } from "@/ai/ground";
import { styleDoc } from "@/ai/planner";
import { type Asset, makeFilm } from "@/engine/film";
import { findIcon } from "@/engine/icons";
import { type Aspect, checkPlan, defaultPlan, FPS, type SpokenWord } from "@/engine/plan";
import { rulesOf, style, styles } from "@/engine/styles";
import { readStyle, rulePlan } from "../support/rules";

const previews = readFileSync("scripts/previews.ts", "utf8");
const ALL = [
  "split-screen-whiteboard",
  "numbered-list-overlay",
  "gradient-backdrop-explainer",
  "giant-text-behind-head",
  "stacked-word-captions",
  "video-on-top-reaction",
  "dark-spotlight-text",
  "glass-ui-graphics",
  "big-word-app-cards",
  "scrapbook-collage",
  "glowing-keywords",
  "chrome-serif-text",
  "paper-pop-out",
  "demo-board-shorts",
  "long-video-to-reels",
  "podcast-clip-styles",
  "dreamy-landscape-explainer",
  "museum-poster-reel",
  "paper-cutout-explainer",
  "clean-grey-explainer",
  "product-launch-promo",
  "feature-news-reel",
  "faceless-broll-reel",
  "narrated-motion-graphics",
  "saas-product-demo",
  "youtube-split-captions",
  "youtube-hook-intro",
  "flower-collage-intro",
  "youtube-full-edit",
  "youtube-broll-edit",
  "youtube-simple-cuts",
];
const SAID =
  "So last year I had two hundred readers and one idea. I wrote every single day for thirty days. Some days it was awful. But on day twenty a big newsletter shared my post and nine thousand people came. Here is what I would do again. Pick one topic. Write before breakfast. And answer every comment yourself. That is the whole plan.".split(
    " ",
  );
const words: SpokenWord[] = [];
{
  let t = 0.4;
  for (const [i, w] of SAID.entries()) {
    const d = 0.14 + w.length * 0.045;
    words.push({ i, asset: "A", text: w, s: +t.toFixed(3), e: +(t + d).toFixed(3) });
    t += d + (/[.]$/.test(w) ? 0.62 : 0.05);
  }
}
const seconds = words.at(-1)!.e + 0.6,
  asset = (id: string, role: Asset["role"]): Asset => ({
    id,
    name: `${id}.mp4`,
    path: "",
    kind: "video",
    w: 1080,
    h: 1920,
    fps: 30,
    seconds: id === "A" ? seconds : 12,
    hasAudio: id === "A",
    hdr: false,
    role,
    faces: id === "A" ? [{ t: 0, x: 0.35, y: 0.25, w: 0.3, h: 0.2 } as never] : [],
    quiet: [],
  });
const assets = [asset("A", "talk"), asset("B", "screen")],
  ctx = (id: string, aspect: Aspect = "9:16"): PlanContext => ({
    style: style(id),
    aspect,
    words,
    assets: assets.map((a) => ({ id: a.id, seconds: a.seconds, kind: a.kind })),
    said: SAID.join(" "),
    script: null,
  });

/** Everything a film must be, whatever the plan said. */
function sound(plan: ReturnType<typeof repair>) {
  const f = makeFilm(plan, { words, assets, rules: rulesOf(style(plan.style)) }),
    eps = 1e-6;
  expect(f.seconds).toBeGreaterThan(1);
  expect(Math.abs(f.seconds * FPS - Math.round(f.seconds * FPS))).toBeLessThan(1e-3);
  let t = 0;
  for (const s of f.shots) {
    expect(Math.abs(s.s - t)).toBeLessThan(1e-3);
    expect(s.e).toBeGreaterThan(s.s);
    expect(s.from).toBeGreaterThanOrEqual(-eps);
    expect(s.to).toBeLessThanOrEqual(seconds + 0.05);
    t = s.e;
  }
  f.scenes.forEach((s, i) => {
    expect(s.e).toBeGreaterThan(s.s);
    expect(s.s).toBeCloseTo(i ? f.scenes[i - 1]!.e : 0, 3);
    expect(style(plan.style).scenes[s.kind]).toBeTruthy();
  });
  expect(f.scenes.at(-1)!.e).toBeCloseTo(f.seconds, 2);
  for (const c of f.captions) {
    expect(c.e).toBeGreaterThan(c.s);
    expect(c.s).toBeGreaterThanOrEqual(-eps);
    expect(c.e).toBeLessThanOrEqual(f.seconds + 0.05);
    for (const w of c.words) {
      expect(w.s).toBeGreaterThanOrEqual(c.s - 0.05);
      expect(w.s).toBeLessThan(c.e);
    }
  }
  for (let i = 1; i < f.captions.length; i++)
    expect(f.captions[i]!.s).toBeGreaterThanOrEqual(f.captions[i - 1]!.e - 0.02);
  const shown = f.captions.flatMap((c) => c.words.map((w) => w.t));
  if (plan.captions.on) expect(shown.length).toBe(f.words.length);
  return f;
}

describe("the 31 styles", () => {
  it("are all here, and no others", () => {
    expect([...styles().keys()].sort()).toEqual([...ALL].sort());
  });
  it.each(ALL)("%s has its files", (id) => {
    const s = style(id),
      dir = join("templates", id);
    expect(existsSync(join(dir, "style.js"))).toBe(true);
    expect(existsSync(join(dir, "style.css"))).toBe(true);
    for (const a of s.assets)
      expect(existsSync(a.startsWith("_kit/") ? join("templates", a) : join(dir, a)), a).toBe(true);
    expect(s.scenes[s.defaultScene]).toBeTruthy();
    expect(s.about.length).toBeLessThanOrEqual(140);
    expect(previews, "a preview plan").toContain(`"${id}": {`);
  });
  it("only name icons that exist", () => {
    for (const s of styles().values()) for (const i of s.icons) expect(findIcon(i), `${s.id}: ${i}`).toBeTruthy();
  });
  it("never reuse a class name the shared graphics rely on", () => {
    const made = (t: string) =>
        new Set(
          [...t.matchAll(/["'`](?:div|span|i|b|p|h3|img)((?:\.[\w-]+)+)["'`]/g)].flatMap((m) =>
            m[1]!.split(".").filter(Boolean),
          ),
        ),
      kit = made(readFileSync("templates/_kit/graphics.js", "utf8")),
      inner = new Set([...kit].filter((c) => !c.startsWith("g-")));
    for (const m of readFileSync("templates/_kit/kit.css", "utf8").matchAll(/\.g-[\w-]+[^{},]*?\s\.([\w-]+)/g))
      inner.add(m[1]!);
    for (const id of ALL)
      expect(
        [...made(readFileSync(`templates/${id}/style.js`, "utf8"))].filter((c) => inner.has(c) && c !== "fill"),
        id,
      ).toEqual([]);
  });
  it("have no leftover template folders", () => {
    expect(
      readdirSync("templates")
        .filter((d) => d !== "_kit")
        .sort(),
    ).toEqual([...ALL].sort());
  });
});

describe("plans", () => {
  it.each(ALL)("%s survives sensible and senseless drafts", (id) => {
    for (let seed = 0; seed < 6; seed++) {
      const c = ctx(id),
        d = draftSchema.parse(
          rulePlan(
            words.map((w) => ({ i: w.i, t: w.text })),
            readStyle(styleDoc(c.style)),
            { seed, clips: [{ id: "B", seconds: 12 }] },
          ),
        ),
        p = repair(toPlan(d, c), c);
      expect(checkPlan(p).ok).toBe(true);
      expect(planProblems(p, c)).toEqual([]);
      sound(p);
    }
    const mad = {
      title: "",
      keep: [
        { from: 900, to: -4 },
        { from: 30, to: 20 },
      ],
      scenes: [
        {
          kind: "nope",
          at: 5000,
          lead: "x".repeat(400),
          key: "We made 77 million",
          graphic: { type: "number", value: 77_000_000, label: "" },
        },
        { kind: "nope", at: -2, graphic: { type: "list", items: [] } },
        { kind: Object.keys(style(id).scenes)[0], at: 3, graphic: { type: "clip", asset: "missing", start: 999 } },
      ],
      keywords: [1, 1, 9999],
      captions: { size: 40 },
    };
    const c = ctx(id),
      parsed = draftSchema.safeParse(mad);
    if (parsed.success) {
      const p = repair(toPlan(parsed.data, c), c);
      expect(checkPlan(p).ok).toBe(true);
      sound(p);
      expect(JSON.stringify(p)).not.toContain("77");
    }
  });
  it.each(ALL)("%s shows footage that was joined to the talk", (id) => {
    for (let seed = 0; seed < 6; seed++) {
      const c = ctx(id),
        // The stand-in is not told about the clip, so it never uses it.
        d = draftSchema.parse(
          rulePlan(
            words.map((w) => ({ i: w.i, t: w.text })),
            readStyle(styleDoc(c.style)),
            { seed },
          ),
        ),
        p = showAll(repair(toPlan(d, c), c), c);
      expect(unseen(p, c)).toEqual([]);
      expect(planProblems(p, c)).toEqual([]);
      sound(p);
    }
  });
  it("refuse anything that is not in the format", () => {
    const ok = defaultPlan("clean-grey-explainer", "9:16", 5);
    expect(checkPlan(ok).ok).toBe(true);
    for (const bad of [
      { ...ok, script: ["x".repeat(200)] },
      { ...ok, extra: 1 },
      { ...ok, aspect: "4:3" },
      { ...ok, look: { accent: "red", variant: null } },
      { ...ok, look: { accent: "#fff;}body{", variant: null } },
      { ...ok, scenes: [] },
      { ...ok, captions: { ...ok.captions, size: 9 } },
      null,
      "plan",
    ])
      expect(checkPlan(bad).ok).toBe(false);
  });
  it("cut words out and play them in the order given", () => {
    const p = {
      ...defaultPlan("clean-grey-explainer", "9:16", words.length - 1),
      keep: [
        { from: 20, to: 25 },
        { from: 0, to: 9 },
      ],
    };
    p.scenes[0]!.kind = "object";
    const f = makeFilm(p, { words, assets, rules: rulesOf(style(p.style)) });
    expect(f.words.map((w) => w.i)).toEqual([20, 21, 22, 23, 24, 25, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(f.seconds).toBeLessThan(seconds / 2);
  });
});

describe("numbers on screen", () => {
  it("are read the way people say them", () => {
    const n = numbersIn("two hundred readers, nine thousand people, 3.5 percent, thirty days and twenty-one steps");
    for (const v of [200, 9000, 3.5, 30, 21]) expect(n.has(v), String(v)).toBe(true);
  });
  it("must have been said", () => {
    const said = numbersIn(SAID.join(" "));
    expect(inventedNumbers("9,000 people", said)).toEqual([]);
    expect(inventedNumbers("up 340%", said)).toEqual([340]);
  });
});
