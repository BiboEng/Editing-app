// What went wrong in the first real videos: a song that was never used, replies that were not true, sentences cut in
// half and figures nobody said. Each case here is one of those.
import { describe, expect, it } from "vitest";
import { emptyBrief, type FileNote, lengthWanted } from "@/ai/brief";
import {
  askedTrack,
  brokenEnds,
  honest,
  type PlanContext,
  planProblems,
  repair,
  type Track,
  unseen,
  wholeSentences,
} from "@/ai/draft";
import { inventedNumbers, numbersIn, stemsOf } from "@/ai/ground";
import { tooLong } from "@/ai/understand";
import { nameIcons } from "@/engine/compose";
import type { Film } from "@/engine/film";
import { findIcon, iconsFor } from "@/engine/icons";
import { defaultPlan, type EditPlan, type Graphic, readPlan, type SpokenWord } from "@/engine/plan";
import { style } from "@/engine/styles";
import { findMusic } from "@/lib/flow";

const SAID =
  "What if you could rent the power of thousands of computers without buying a single one? That's cloud computing. Think about it like Uber. You simply pay for one ride whenever you need it. Scale back down when demand drops. Tech giants like Amazon, Microsoft, and Google make this possible through massive data centers around the world.";
const words: SpokenWord[] = SAID.split(" ").map((text, i) => ({
    i,
    asset: "talk",
    text,
    s: i * 0.4,
    e: i * 0.4 + 0.3,
  })),
  at = (w: string) => words.findIndex((x) => x.text === w),
  text = (p: EditPlan) =>
    p.keep
      .map((k) => words.slice(k.from, k.to + 1).map((w) => w.text))
      .flat()
      .join(" "),
  plan = (o: Partial<EditPlan>): EditPlan => ({
    ...defaultPlan("product-launch-promo", "9:16", words.length - 1),
    scenes: [{ kind: "light", at: 0, lead: null, key: null, graphic: null, change: "auto" }],
    ...o,
  }),
  song: Track = { id: "song", name: "Interstellar Official Soundtrack _ First Step.mp4", sound: false },
  ctx: PlanContext = {
    style: style("product-launch-promo"),
    aspect: "9:16",
    words,
    assets: [
      { id: "talk", seconds: 40, kind: "video" },
      { id: "song", seconds: 110, kind: "video" },
    ],
    said: SAID,
    script: null,
    tracks: [song],
  };

describe("cuts", () => {
  it("never stop on the first word of a sentence", () => {
    const p = plan({ keep: [{ from: 0, to: at("Tech") }] });
    expect(brokenEnds(p.keep, words)).toHaveLength(1);
    expect(text(wholeSentences(p, words))).toMatch(/drops\.$/);
  });
  it("keep a sentence a scene was written for", () => {
    const p = plan({ keep: [{ from: 0, to: at("Tech") }] });
    p.scenes.push({ ...p.scenes[0]!, at: at("Google") });
    expect(text(wholeSentences(p, words))).toBe(SAID);
  });
  it("don't drop the last word of a sentence", () => {
    const p = plan({
      keep: [
        { from: 0, to: at("one?") - 1 },
        { from: at("That's"), to: at("computing.") - 1 },
        { from: at("Think"), to: words.length - 1 },
      ],
    });
    expect(text(wholeSentences(p, words))).toBe(SAID);
  });
  it("still take out a stumble, a whole sentence, and change the order", () => {
    for (const keep of [
      [
        { from: 0, to: 3 },
        { from: 6, to: at("one?") },
      ],
      [
        { from: 0, to: at("one?") },
        { from: at("Scale"), to: at("drops.") },
      ],
      [
        { from: at("Scale"), to: at("drops.") },
        { from: 0, to: at("one?") },
      ],
    ])
      expect(wholeSentences(plan({ keep }), words).keep).toEqual(keep);
  });
});

describe("what is shown", () => {
  const stems = stemsOf(SAID);
  it("a chart needs figures that were said, however small", () => {
    const chart: Graphic = {
      type: "chart",
      shape: "bars",
      title: "Traffic",
      points: [
        { label: "Before", value: 1 },
        { label: "Viral", value: 2 },
        { label: "Stable", value: 3 },
      ],
      at: 0,
    };
    const p = plan({ scenes: [{ kind: "light", at: 0, lead: null, key: "power", graphic: chart, change: "auto" }] });
    expect(planProblems(p, ctx).join()).toMatch(/nobody said/);
    expect(repair(p, ctx).scenes[0]!.graphic).toBeNull();
  });
  it("lines nobody said are left out, and ways to say the same are not", () => {
    const card = (lines: string[]): Graphic => ({
      type: "compare",
      left: { title: "Old way", lines: ["Buying computers"], at: null },
      right: { title: "New way", lines, at: null },
    });
    expect(honest(card(["Pay per ride", "Scale instantly"]), stems)).toMatchObject({
      right: { lines: ["Pay per ride"] },
    });
    expect(honest(card(["Rents compute power"]), stems)).not.toBeNull();
    expect(honest(card(["Saves millions"]), stems)).toBeNull();
  });
  it("a big word is what was said", () => {
    const p = plan({ scenes: [{ kind: "light", at: 0, lead: null, key: "scale up", graphic: null, change: "auto" }] });
    expect(repair(p, ctx).scenes[0]!.key).toBe("scale");
  });
  it("a counter needs an exact figure, not a vague one", () => {
    const n = (value: number): Graphic => ({
        type: "number",
        value,
        from: null,
        prefix: null,
        suffix: null,
        label: "computers",
        at: 0,
      }),
      left = (value: number, said = SAID) =>
        repair(plan({ scenes: [{ kind: "light", at: 0, lead: null, key: null, graphic: n(value), change: "auto" }] }), {
          ...ctx,
          said,
        }).scenes[0]!.graphic;
    expect(left(1000)).toBeNull();
    expect(left(1)).toBeNull();
    expect(left(9000, "nine thousand computers")).not.toBeNull();
  });
  it("thousands is a number", () => {
    expect(inventedNumbers("1000s of computers", numbersIn(SAID))).toEqual([]);
  });
});

describe("their own music", () => {
  it.each([
    "you didnt use the interstellar audio i gave??",
    "like use it as the background music in the actual video",
    "edit this video and use the interstellar music in the bg",
    "add my song",
  ])("is understood: %s", (t) => expect(askedTrack(t, [song])).toBe("song"));
  it.each([
    "remove the music",
    "make the music quieter",
    "make the captions bigger",
    "what music is this?",
    "no music please",
  ])("is left alone: %s", (t) => expect(askedTrack(t, [song])).toBeNull());
  it("is not a clip: it is never shown, and nobody asks for it to be", () => {
    const clip: Graphic = { type: "clip", asset: "song", start: 0, caption: null },
      p = plan({ scenes: [{ kind: "light", at: 0, lead: null, key: null, graphic: clip, change: "auto" }] });
    p.music.asset = "song";
    expect(repair(p, ctx).scenes[0]!.graphic).toBeNull();
    expect(repair(p, ctx).music.asset).toBe("song");
    expect(unseen(p, ctx)).toEqual([]);
  });
  it("must be a file that is there", () => {
    const p = plan({});
    p.music.asset = "someone-elses-file";
    expect(planProblems(p, ctx).join()).toMatch(/no sound file/);
    expect(repair(p, ctx).music.asset).toBeNull();
  });
  it("older plans open without it", () => {
    const old = JSON.parse(JSON.stringify(plan({}))) as { music: { asset?: unknown } };
    delete old.music.asset;
    expect(readPlan(JSON.stringify(old)).music.asset).toBeNull();
  });

  const file = (o: Partial<FileNote>): FileNote => ({
    id: "talk",
    name: "me.mp4",
    kind: "video",
    seconds: 44,
    shape: "vertical",
    role: "talk",
    words: 120,
    said: "",
    summary: null,
    hasAudio: true,
    ...o,
  });
  const film = file({ id: "song", name: song.name, role: "screen", words: 0, seconds: 110 }),
    mp3 = file({ id: "mp3", name: "beat.mp3", kind: "audio", role: "voice", words: 0 });
  it("is found among the uploads", () => {
    expect(findMusic([file({}), film], "use the interstellar music in the bg")).toBe("song");
    expect(findMusic([file({}), mp3], "")).toBe("mp3");
    expect(findMusic([file({}), film], "", 2)).toBe("song");
  });
  it("is not mistaken for footage or for the speaker", () => {
    expect(findMusic([file({}), film], "join these")).toBeNull();
    expect(findMusic([mp3], "")).toBeNull();
    expect(findMusic([file({}), film], "", 1)).toBeNull();
    expect(findMusic([file({}), file({ id: "b", name: "part two.mp4" })], "add music")).toBeNull();
  });
});

describe("questions about length", () => {
  const f = [{ seconds: 44 }, { seconds: 110 }] as FileNote[];
  it("never offer more than there is", () => {
    expect(tooLong("Up to 2 minutes", f, 2)).toBe(true);
    expect(tooLong("Around 45 seconds", f, 2)).toBe(false);
    expect(tooLong("Only the pauses", f, 2)).toBe(false);
  });
  it("are remembered", () => {
    const b = (answer: string) => ({ ...emptyBrief(), answers: [{ topic: "cut" as const, question: "", answer }] });
    expect(lengthWanted(b("Around 45 seconds"))).toEqual({ seconds: 45, most: false });
    expect(lengthWanted(b("Under 1 minute"))).toEqual({ seconds: 60, most: true });
    expect(lengthWanted(b("You decide"))).toBeNull();
  });
});

describe("icons", () => {
  it("everyday words have one", () => {
    for (const n of ["desktop", "software", "storage", "insurance", "pc", "apps"])
      expect(findIcon(n), n).not.toBeNull();
  });
  it("a product we have no logo for shows its name, never a dot", () => {
    const film = {
      scenes: [
        { graphic: { type: "icons", items: [{ text: "Amazon", icon: "logo:amazon" }] } },
        { graphic: { type: "list", items: [{ text: "Amazon <b>", icon: "logo:amazon" }] } },
        { graphic: { type: "phone", notes: [{ title: "Hello", icon: null }] } },
      ],
    } as unknown as Film;
    nameIcons(film);
    const [tile, row] = film.scenes
      .slice(0, 2)
      .map((s) => (s.graphic as unknown as { items: { icon: string | null }[] }).items[0]!.icon);
    expect(row).toBeNull();
    expect((film.scenes[2]!.graphic as unknown as { notes: { icon: string }[] }).notes[0]!.icon).toBe("bell");
    expect(iconsFor([tile!])[tile!]!.svg).toContain(">Amazon</text>");
    expect(iconsFor(["word:<b>x"])["word:<b>x"]!.svg).not.toContain("<b>");
  });
});
