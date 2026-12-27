// Makes the small films in the style gallery:  npm run previews [-- id,id] [--stills]
// They are real renders of the real templates. The presenter, the planner app and the footage are drawn in `samples/`,
// and nobody's voice is used, so the films can be shown in public. Finished files go to public/previews.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { analyse } from "../src/engine/analyse";
import { ffmpeg } from "../src/engine/ff";
import type { Asset } from "../src/engine/film";
import { makeVideo } from "../src/engine/make";
import { hairAbove } from "../src/engine/matte";
import { checkPlan, type EditPlan, type Graphic, SCRIPT, scriptWords, type SpokenWord } from "../src/engine/plan";
import { probe } from "../src/engine/probe";
import { sheet, stills, stillTimes } from "../src/engine/stills";
import { style, styles } from "../src/engine/styles";
import { sample } from "./samples";

type At = (word: string, nth?: number) => number;
type Row = [kind: string, line: number, lead?: string | null, key?: string | null, graphic?: Graphic | null];
interface Preview {
  lines?: string[];
  clips?: ("screen" | "footage")[];
  rows: (at: At) => Row[];
  look?: Partial<EditPlan["look"]>;
  captions?: boolean;
  poster?: number;
}

const TALK = (JSON.parse(readFileSync("samples/talk.json", "utf8")) as { lines: string[] }).lines;
const item = (text: string, icon: string | null = null, at: number | null = null) => ({ text, icon, at });
const phone = (at: At): Graphic => ({
  type: "icons",
  items: [item("My phone", "smartphone", at("phone")), item("The kitchen", "cooking-pot", at("kitchen"))],
});
const water = (at: At): Graphic => ({
  type: "steps",
  items: [item("Water", "glass-water", at("water")), item("Coffee", "coffee", at("coffee"))],
});
const glass = (at: At): Graphic => ({ type: "icons", items: [item("Water", "glass-water", at("water"))] });
const note = (at: At): Graphic => ({
  type: "window",
  app: "notes",
  title: "Today",
  lines: [item("One line", null, at("line")), item("about the day", null, at("about"))],
  button: null,
});
const five = (at: At): Graphic => ({
  type: "number",
  value: 5,
  from: 0,
  prefix: null,
  suffix: null,
  label: "minutes",
  at: at("five"),
});
const three = (at: At): Graphic => ({
  type: "number",
  value: 3,
  from: 0,
  prefix: null,
  suffix: null,
  label: "small things",
  at: at("three"),
});
const clip = (asset: string, start: number): Graphic => ({ type: "clip", asset, start, caption: null });
const M = "my mornings",
  T = "Three small things changed";

const DAY = [
  "Your day is spread over five apps.",
  "Meet Daybook, a calm new planner.",
  "Add a task with just one click.",
  "Then see the whole week at once.",
  "Share it with just a single link.",
  "And start with today.",
];
const apps = (at: At): Graphic => ({
  type: "icons",
  items: [
    item("Mail", "mail", at("day")),
    item("Chat", "message-circle", at("is")),
    item("Notes", "notebook-pen", at("spread")),
    item("Files", "folder", at("over")),
    item("Calendar", "calendar-days", at("five")),
  ],
});
const NEWS = [
  "Daybook has a week view now.",
  "Open it from the side.",
  "Every task is a bar.",
  "Friday is the busy day.",
  "So you can move things early.",
];

export const PREVIEWS: Record<string, Preview> = {
  "split-screen-whiteboard": {
    rows: (a) => [
      ["board", 1, null, null, three(a)],
      ["board", 2, null, null, phone(a)],
      ["board", 3, null, null, water(a)],
      ["full", 4, "And I write down", "one line"],
      ["board", 5, null, null, five(a)],
    ],
  },
  "numbered-list-overlay": {
    rows: (a) => [
      ["intro", 1],
      ["item", 2, null, "My phone", { type: "icons", items: [item("The kitchen", "cooking-pot", a("kitchen"))] }],
      ["item", 3, null, "Water", glass(a)],
      ["item", 4, null, "One line", note(a)],
      ["intro", 5],
    ],
  },
  "gradient-backdrop-explainer": {
    rows: (a) => [
      ["stage", 1, T, M],
      ["panel", 2, null, null, phone(a)],
      ["stage", 3, "I drink water", "before coffee"],
      ["panel", 4, null, null, note(a)],
      ["room", 5, "It takes", "five minutes"],
    ],
  },
  "giant-text-behind-head": {
    rows: (a) => [
      ["giant", 1, T, M],
      ["page", 2, null, null, phone(a)],
      ["giant", 3, "I drink water", "before coffee"],
      ["page", 4, null, null, note(a)],
      ["giant", 5, "It takes", "five minutes"],
    ],
  },
  "stacked-word-captions": {
    rows: () => [
      ["words", 1],
      ["stack", 2],
      ["hero", 3, null, "water"],
      ["stack", 4],
      ["hero", 5, null, "five minutes"],
    ],
  },
  "video-on-top-reaction": {
    clips: ["screen"],
    rows: (a) => [
      ["full", 1, T, M],
      ["split", 2, null, null, phone(a)],
      ["split", 3, null, null, glass(a)],
      ["screen", 4, null, null, clip("S", 1.9)],
      ["full", 5, "It takes", "five minutes"],
    ],
  },
  "dark-spotlight-text": {
    rows: (a) => [
      ["wide", 1, T, M],
      ["card", 2, "I leave my phone", "in the kitchen"],
      ["wide", 3, "I drink water", "before coffee"],
      ["close", 4, "And I write down", "one line"],
      ["card", 5, null, "minutes", five(a)],
    ],
  },
  "glass-ui-graphics": {
    rows: (a) => [
      ["hook", 1, T, M],
      ["world", 2, "I leave my phone", null, phone(a)],
      ["studio", 3, "I drink", "water", glass(a)],
      ["world", 4, "And I write down", null, note(a)],
      ["hook", 5, "It takes", "five minutes"],
    ],
  },
  "big-word-app-cards": {
    rows: (a) => [
      ["room", 1],
      ["card", 2, null, null, phone(a)],
      ["card", 3, null, null, water(a)],
      ["card", 4, null, null, note(a)],
      ["promise", 5, "It takes", "five minutes"],
    ],
  },
  "scrapbook-collage": {
    rows: (a) => [
      ["close", 1, T, M],
      [
        "board",
        2,
        null,
        "My phone",
        {
          type: "list",
          title: null,
          items: [item("my phone", null, a("phone")), item("in the kitchen", null, a("kitchen"))],
        },
      ],
      ["collage", 3, "I drink", "water"],
      ["board", 4, null, "One line", { type: "quote", text: "one line about the day", by: null, at: a("one") }],
      ["wide", 5, "It takes", "five minutes"],
    ],
  },
  "glowing-keywords": {
    rows: (a) => [
      ["key", 1, T, "mornings"],
      ["trail", 2, "I leave my phone", "in the kitchen", phone(a)],
      ["key", 3, "I drink", "water"],
      ["key", 4, "And I write down", "one line"],
      ["trail", 5, "It takes", "five minutes", five(a)],
    ],
  },
  "chrome-serif-text": {
    rows: (a) => [
      ["word", 1, T, M],
      [
        "object",
        2,
        null,
        "kitchen",
        {
          type: "phone",
          notes: [{ app: "Messages", title: "New message", text: null, icon: "message-circle", at: a("phone") }],
        },
      ],
      ["word", 3, "I drink water", "before coffee"],
      ["card", 4, "And I write down", "one line"],
      ["object", 5, null, "minutes", five(a)],
    ],
  },
  "paper-pop-out": {
    rows: (a) => [
      ["split", 1, null, null, three(a)],
      ["split", 2, null, null, phone(a)],
      ["split", 3, null, null, water(a)],
      ["full", 4],
      ["split", 5, null, null, five(a)],
    ],
  },
  "demo-board-shorts": {
    rows: (a) => [
      ["split", 1, null, null, three(a)],
      [
        "canvas",
        2,
        null,
        null,
        {
          type: "phone",
          notes: [
            { app: "Messages", title: "New message", text: null, icon: "message-circle", at: a("leave") },
            { app: "Clock", title: "In the kitchen", text: null, icon: "alarm-clock", at: a("kitchen") },
          ],
        },
      ],
      ["split", 3, null, null, water(a)],
      ["split", 4, null, null, note(a)],
      ["full", 5],
    ],
  },
  "long-video-to-reels": {
    rows: (a) => [
      ["full", 1, null, M],
      ["split", 2, null, null, phone(a)],
      ["split", 3, null, null, water(a)],
      ["line", 4, "And I write down", "one line"],
      ["split", 5, null, null, five(a)],
    ],
  },
  "podcast-clip-styles": {
    rows: (a) => [
      ["speaker", 1, T, M],
      ["dark", 2, "I leave my phone", null, phone(a)],
      ["light", 3, "I drink water", "before coffee"],
      ["speaker", 4, "And I write down", "one line"],
      ["light", 5, "It takes", "five minutes"],
    ],
  },
  "flower-collage-intro": {
    rows: (a) => [
      ["room", 1, T, M],
      ["paper", 2, "I leave my phone", "in the kitchen"],
      ["night", 3, "I drink water before coffee", null, water(a)],
      ["paper", 4, "And I write down", "one line"],
      ["room", 5, "It takes", "five minutes"],
    ],
    poster: 4.9,
  },
  "youtube-split-captions": {
    rows: (a) => [
      ["split", 1, "Three small things", "changed my mornings"],
      ["screen", 2, null, null, phone(a)],
      ["split", 3, "I drink water", "before coffee"],
      ["chapter", 4, null, "One line"],
      ["split", 5, "It takes", "five minutes"],
    ],
  },
  "youtube-hook-intro": {
    rows: (a) => [
      ["words", 1, null, "mornings"],
      ["card", 2, null, null, phone(a)],
      ["words", 3, null, "water"],
      ["card", 4, null, null, note(a)],
      ["count", 5, "It takes", null, five(a)],
    ],
  },
  "youtube-full-edit": {
    rows: (a) => [
      ["talk", 1],
      ["figure", 2, "I leave my phone", "in the kitchen", phone(a)],
      ["board", 3, "I drink water before coffee", null, water(a)],
      ["talk", 4],
      ["figure", 5, "It takes", null, five(a)],
    ],
    poster: 5,
  },
  "youtube-broll-edit": {
    clips: ["screen"],
    rows: (a) => [
      ["talk", 1],
      ["side", 2, "I leave my phone", null, phone(a)],
      ["talk", 3],
      ["cutaway", 4, null, null, clip("S", 1.9)],
      ["talk", 5],
    ],
    poster: 5,
  },
  "youtube-simple-cuts": {
    rows: () => [
      ["talk", 1],
      ["point", 3],
      ["talk", 4],
      ["point", 5],
    ],
  },
  "dreamy-landscape-explainer": {
    lines: [
      "A calm inbox takes three small steps.",
      "First, turn off all of the sounds.",
      "Then answer twice a day, not all day.",
      "Archive the rest without reading it.",
      "And close the tab until tomorrow.",
    ],
    rows: (a) => [
      ["view", 1, "A calm inbox takes", "three small steps"],
      [
        "step",
        2,
        "First, turn off",
        "all of the sounds",
        { type: "phone", notes: [{ app: "Mail", title: "Sounds off", text: null, icon: "bell-off", at: a("sounds") }] },
      ],
      [
        "step",
        3,
        "Then answer",
        "twice a day",
        {
          type: "chat",
          name: null,
          messages: [
            { side: "left", text: "Did you get my note?", at: a("answer") },
            { side: "right", text: "Yes, all good", at: a("twice") },
          ],
        },
      ],
      [
        "step",
        4,
        "Archive the rest",
        "without reading",
        {
          type: "window",
          app: "app",
          title: "Inbox",
          lines: [item("Old offers", "archive", a("archive")), item("Newsletters", "archive", a("rest"))],
          button: "Archive",
        },
      ],
      ["end", 5, "Close the tab", "until tomorrow"],
    ],
  },
  "museum-poster-reel": {
    lines: [
      "Time is the only thing you cannot buy.",
      "So choose who gets it.",
      "Answer the calls that matter.",
      "And let the rest wait.",
    ],
    rows: () => [
      ["hourglass", 1, "Time is the only thing", "you cannot buy"],
      ["bust", 2, "So choose", "who gets it"],
      ["telephone", 3, "Answer the calls", "that matter"],
      ["words", 4, "And let the rest", "wait"],
    ],
  },
  "paper-cutout-explainer": {
    lines: [
      "This town had one cinema.",
      "One man ran every film by hand.",
      "Then the city grew up around it.",
      "The paper said it would close.",
      "But the camera is still running.",
    ],
    rows: () => [
      ["place", 1, "This town had", "one cinema"],
      ["person", 2, "One man ran", "every film"],
      ["climb", 3, "Then the city", "grew up"],
      ["news", 4, null, "It would close"],
      ["thing", 5, "But the camera is", "still running"],
    ],
  },
  "clean-grey-explainer": {
    lines: [
      "Good notes are short.",
      "Write one idea on one card.",
      "Link it to another card.",
      "Then read them on Sunday.",
    ],
    rows: (a) => [
      ["object", 1, null, null, { type: "icons", items: [item("Notes", "notebook-pen", a("notes"))] }],
      [
        "object",
        2,
        null,
        null,
        { type: "window", app: "notes", title: "Card", lines: [item("One idea", null, a("idea"))], button: null },
      ],
      [
        "object",
        3,
        null,
        null,
        {
          type: "steps",
          items: [item("This card", "file-text", a("link")), item("Another card", "file-text", a("another"))],
        },
      ],
      [
        "object",
        4,
        null,
        null,
        { type: "icons", items: [item("Read", "book-open", a("read")), item("Sunday", "calendar-days", a("sunday"))] },
      ],
    ],
  },
  "product-launch-promo": {
    lines: DAY,
    rows: (a) => [
      ["dark", 1, null, "five apps", apps(a)],
      ["light", 2, null, "Daybook", { type: "icons", items: [item("Daybook", "sun", a("daybook"))] }],
      [
        "light",
        3,
        null,
        "one click",
        {
          type: "window",
          app: "app",
          title: "Today",
          lines: [item("Call the print shop", null, a("add")), item("Finish the price list", null, a("task"))],
          button: "Add task",
        },
      ],
      [
        "dark",
        4,
        null,
        "whole week",
        {
          type: "chart",
          shape: "bars",
          title: "This week",
          points: [
            { label: "Mon", value: 4 },
            { label: "Tue", value: 6 },
            { label: "Wed", value: 5 },
            { label: "Thu", value: 7 },
            { label: "Fri", value: 9 },
          ],
          at: a("whole"),
        },
      ],
      [
        "light",
        5,
        null,
        "single link",
        { type: "steps", items: [item("Share", "share-2", a("share")), item("A link", "link", a("link"))] },
      ],
      ["dark", 6, null, "today", { type: "icons", items: [item("Today", "calendar-days", a("today"))] }],
    ],
  },
  "feature-news-reel": {
    lines: NEWS,
    clips: ["screen"],
    rows: (a) => [
      ["area", 1, null, null, clip("S", 8.6)],
      [
        "area",
        2,
        null,
        null,
        {
          type: "steps",
          items: [item("Open the side", "folder", a("open")), item("This week", "calendar-days", a("side"))],
        },
      ],
      [
        "area",
        3,
        null,
        null,
        {
          type: "chart",
          shape: "bars",
          title: "This week",
          points: [
            { label: "Mon", value: 4 },
            { label: "Tue", value: 6 },
            { label: "Wed", value: 5 },
            { label: "Thu", value: 7 },
            { label: "Fri", value: 9 },
          ],
          at: a("task"),
        },
      ],
      ["area", 4, null, null, { type: "quote", text: "Friday is the busy day", by: null, at: a("friday") }],
      [
        "area",
        5,
        null,
        null,
        {
          type: "compare",
          left: { title: "Friday", lines: ["Too much"], at: a("so") },
          right: { title: "Early", lines: ["Move things"], at: a("move") },
        },
      ],
    ],
  },
  "faceless-broll-reel": {
    lines: [
      "Three walks worth waking up for.",
      "The mailbox hill, before anyone is up.",
      "The green valley, after rain.",
      "The old door, at dusk.",
      "Bring a warm jacket.",
    ],
    clips: ["footage"],
    rows: () => [
      ["hook", 1, "Three walks worth", "waking up for"],
      ["item", 2, "before anyone is up", "The mailbox hill", clip("F", 0.2)],
      ["item", 3, "after rain", "The green valley", clip("F", 4.3)],
      ["item", 4, "at dusk", "The old door", clip("F", 8.3)],
      ["end", 5, "Bring a", "warm jacket"],
    ],
    captions: false,
  },
  "narrated-motion-graphics": {
    lines: [
      "Stop waiting for the right moment.",
      "There is no right moment.",
      "There is only a first step.",
      "Then another, and another.",
      "So take it today.",
    ],
    rows: (a) => [
      ["type", 1, "Stop waiting for", "the right moment"],
      ["type", 2, "There is", "no right moment"],
      ["type", 3, "There is only", "a first step"],
      [
        "figure",
        4,
        "Then another",
        null,
        {
          type: "steps",
          items: [
            item("First", "footprints", a("then")),
            item("Another", "footprints", a("another")),
            item("Another", "footprints", a("another", 2)),
          ],
        },
      ],
      ["type", 5, "So take it", "today"],
    ],
  },
  "saas-product-demo": {
    lines: DAY,
    clips: ["screen"],
    rows: (a) => [
      ["hook", 1, null, "five apps", apps(a)],
      ["reveal", 2, "Meet", "Daybook"],
      ["feature", 3, "Add a task with just", "one click", clip("S", 1.2)],
      ["feature", 4, "Then see the", "whole week", clip("S", 8.3)],
      ["feature", 5, "Share it with just", "a single link", clip("S", 12.6)],
      ["end", 6, "And start with", "today"],
    ],
  },
};

const seen = new Map<string, Promise<Asset>>();
const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The plan and the material for one preview. */
export async function previewOf(id: string): Promise<{ plan: EditPlan; words: SpokenWord[]; assets: Asset[] }> {
  const p = PREVIEWS[id]!,
    st = style(id),
    talk = !p.lines,
    lines = p.lines ?? TALK,
    s = scriptWords(lines),
    assets: Asset[] = [];
  const add = async (k: string, name: Parameters<typeof sample>[0]) => {
    const a = structuredClone(
      await (seen.get(name) ??
        seen
          .set(
            name,
            sample(name).then(
              async (path) => (await analyse({ id: k, name: `${name}.mp4`, path }, await probe(path), {})).asset,
            ),
          )
          .get(name)!),
    );
    a.id = k;
    assets.push(a);
    return a;
  };
  if (talk) {
    const wide = st.aspect === "16:9" ? "-wide" : "",
      a = await add("P", `presenter${wide}`);
    a.role = "talk";
    a.mask = await sample(`presenter${wide}-mask`);
    a.room = await sample(`presenter${wide}-room`);
    a.hair = await hairAbove(a.path, a, a.faces);
  } else
    assets.push({
      id: SCRIPT,
      name: "text",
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
  for (const c of p.clips ?? []) await add(c === "screen" ? "S" : "F", c);
  const words = s.words.map((w) => ({ ...w, asset: talk ? "P" : SCRIPT })),
    starts: number[] = [];
  let n = 0;
  for (const l of lines) {
    starts.push(n);
    n += l.split(/\s+/).length;
  }
  const at: At = (w, nth = 1) => {
    const hit = words.filter((x) => flat(x.text) === flat(w))[nth - 1];
    if (!hit) throw new Error(`${id}: nobody says "${w}"`);
    return hit.i;
  };
  const raw = {
    v: 1,
    style: id,
    aspect: st.aspect,
    title: talk ? "My mornings" : st.name,
    script: talk ? null : lines,
    keep: [{ from: 0, to: words.length - 1 }],
    pace: "natural",
    scenes: p
      .rows(at)
      .map(([kind, line, lead, key, graphic]) => ({
        kind,
        at: starts[line - 1],
        lead: lead ?? null,
        key: key ?? null,
        graphic: graphic ?? null,
        change: "auto",
      })),
    keywords: words
      .filter((w) =>
        ["mornings", "phone", "water", "line", "five", "daybook", "week", "friday", "short", "idea", "sunday"].includes(
          flat(w.text),
        ),
      )
      .map((w) => w.i),
    fixes: [],
    captions: { on: p.captions ?? true, size: 1, place: "auto", upper: false },
    look: { accent: null, variant: null, ...p.look },
    music: { bed: "none", level: 0 },
    sounds: { on: false, level: 0 },
  };
  const c = checkPlan(raw);
  if (!c.ok) throw new Error(`${id}: ${JSON.stringify(c.problems)}`);
  for (const s of c.plan.scenes) if (!st.scenes[s.kind]) throw new Error(`${id} has no scene called ${s.kind}`);
  return { plan: c.plan, words, assets };
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/previews.ts")) {
  const args = process.argv.slice(2),
    only = args.includes("--stills"),
    ids = args.find((a) => !a.startsWith("--"))?.split(",") ?? [...styles().keys()],
    OUT = resolve("public/previews");
  mkdirSync(OUT, { recursive: true });
  let bad = 0;
  for (const id of ids) {
    const t0 = Date.now(),
      work = resolve(".tmp/previews", id);
    try {
      const { plan, words, assets } = await previewOf(id),
        st = style(id),
        full = join(work, "full.mp4"),
        r = await makeVideo({
          plan,
          words,
          assets,
          work: join(work, "w"),
          out: full,
          ...(only ? { stillsAt: (f) => stillTimes(f, 6) } : {}),
        });
      if (only) {
        await sheet(
          await stills(join(work, "w/film"), stillTimes(r.film, 6), join(work, "stills")),
          join(work, "sheet.jpg"),
          st.aspect === "16:9" ? 3 : 6,
          st.aspect === "16:9" ? 520 : 260,
        );
      } else {
        const size = st.aspect === "16:9" ? "864:486" : "486:864",
          at = PREVIEWS[id]!.poster ?? Math.min(r.seconds - 0.3, r.film.scenes[0]!.e * 0.86);
        await Promise.all([
          ffmpeg([
            "-i",
            full,
            "-an",
            "-vf",
            `scale=${size}:flags=lanczos`,
            "-c:v",
            "libx264",
            "-preset",
            "slow",
            "-crf",
            "27",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-map_metadata",
            "-1",
            join(OUT, `${id}.mp4`),
          ]),
          ffmpeg([
            "-ss",
            at.toFixed(2),
            "-i",
            full,
            "-frames:v",
            "1",
            "-update",
            "1",
            "-vf",
            `scale=${size}:flags=lanczos`,
            "-q:v",
            "4",
            join(OUT, `${id}.jpg`),
          ]),
        ]);
        rmSync(join(work, "w"), { recursive: true, force: true });
      }
      console.log(`${r.notes.length ? "!!" : "ok"} ${id} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      for (const n of r.notes) console.log("     ", n);
    } catch (e) {
      bad++;
      console.log(`XX ${id}: ${String((e as Error).message).slice(0, 300)}`);
    }
  }
  process.exit(bad ? 1 : 0);
}
