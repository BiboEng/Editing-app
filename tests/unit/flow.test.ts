// The conversation's locks and choices, against a real database.
import { describe, expect, it } from "vitest";
import { emptyBrief, type FileNote } from "@/ai/brief";
import { styles } from "@/engine/styles";
import { balance, grantSignup } from "@/lib/credits";
import { db } from "@/lib/db";
import { cancel, firstShape, make, own, retryRender, stylesFor } from "@/lib/flow";

let n = 0;
const person = async () => {
  const id = `f${Date.now()}${n++}`;
  await db.user.create({ data: { id, name: "Test", email: `${id}@example.test` } });
  await grantSignup(id);
  return id;
};
const ready = async (userId: string, seconds = 30) => {
  const p = await db.project.create({ data: { userId, state: "ready", styleId: "clean-grey-explainer" } });
  const a = await db.asset.create({
    data: {
      userId,
      projectId: p.id,
      name: "a.mp3",
      key: "x",
      kind: "audio",
      bytes: 1,
      seconds,
      hasAudio: true,
      state: "ready",
    },
  });
  await db.project.update({ where: { id: p.id }, data: { brief: JSON.stringify({ ...emptyBrief(), round: [a.id] }) } });
  return p.id;
};
const file = (o: Partial<FileNote>): FileNote => ({
  id: "a",
  name: "a",
  kind: "video",
  seconds: 20,
  shape: "tall",
  role: "talk",
  words: 40,
  said: "",
  summary: null,
  ...o,
});

describe("Make my video", () => {
  it("starts once and takes the credits once, however often it is clicked", async () => {
    const me = await person(),
      p = await ready(me, 70),
      all = await Promise.all(Array.from({ length: 5 }, () => make(p, me)));
    expect(all.filter((r) => r.started)).toHaveLength(1);
    expect(await balance(me)).toBe(8);
    expect(await db.render.count({ where: { version: { video: { projectId: p } } } })).toBe(1);
    expect(await db.job.count({ where: { projectId: p, type: "render" } })).toBe(1);
  });
  it("leaves the project as it was when there are not enough credits", async () => {
    const me = await person(),
      p = await ready(me, 60 * 11);
    await expect(make(p, me)).rejects.toThrow(/credit/);
    expect((await db.project.findUniqueOrThrow({ where: { id: p } })).state).toBe("ready");
    expect(await balance(me)).toBe(10);
    expect(await db.render.count({ where: { version: { video: { projectId: p } } } })).toBe(0);
  });
  it("gives the credits back the moment it is stopped, once", async () => {
    const me = await person(),
      p = await ready(me, 70);
    await make(p, me);
    const r = await db.render.findFirstOrThrow({ where: { version: { video: { projectId: p } } } });
    expect(await balance(me)).toBe(8);
    await Promise.all([cancel(me, r.id), cancel(me, r.id)]);
    expect(await balance(me)).toBe(10);
    await retryRender(me, r.id);
    expect(await balance(me)).toBe(8);
  });
  it("does not open somebody else's project", async () => {
    const p = await ready(await person()),
      other = await person();
    await expect(own(p, other)).rejects.toThrow(/find/);
    await expect(make(p, other)).rejects.toThrow(/find/);
  });
});

describe("which styles fit", () => {
  const ids = (f: FileNote[]) => stylesFor(f).map((s) => s.id);
  it("offers everything for a talking video, and never on-camera styles for a voice", () => {
    expect(ids([file({})]).length).toBe(
      [...styles().values()].filter(
        (s) => !s.comingSoon && (s.inputs.includes("talking") || s.inputs.includes("audio")),
      ).length,
    );
    for (const s of stylesFor([file({ kind: "audio", role: "voice" })])) expect(s.inputs).toContain("audio");
  });
  it("asks every file to fit when they are edited separately", () => {
    const f = [file({}), file({ kind: "audio", role: "voice" })];
    for (const s of stylesFor(f, "separate")) expect(s.inputs).toContain("audio");
    expect(stylesFor(f, "combine").length).toBeGreaterThan(stylesFor(f, "separate").length);
    expect(stylesFor(f, "separate").length).toBeGreaterThanOrEqual(3);
  });
  it("joins footage only in styles that can show it", () => {
    const clip = (id: string) => Object.values(styles().get(id)!.scenes).some((s) => s.graphics.includes("clip"));
    for (const first of [file({}), file({ kind: "audio", role: "voice" }), file({ role: "broll", words: 0 })]) {
      const can = stylesFor([first, file({ role: "screen", words: 0 })], "combine");
      expect(can.length).toBeGreaterThanOrEqual(3);
      for (const s of can) expect(clip(s.id), s.id).toBe(true);
    }
  });
  it("always has at least three to suggest", () => {
    for (const f of [
      file({}),
      file({ kind: "audio", role: "voice" }),
      file({ role: "screen", words: 0 }),
      file({ role: "broll", words: 0 }),
    ])
      expect(ids([f]).length).toBeGreaterThanOrEqual(3);
  });
});

describe("the first shape", () => {
  const s = [...styles().values()].find((x) => x.aspect === "16:9")!,
    tall = [...styles().values()].find((x) => x.aspect === "9:16")!,
    b = (description: string) => ({ ...emptyBrief(), description });
  it("follows where it will be posted", () => {
    expect(firstShape(b("for TikTok"), s)).toBe("9:16");
    expect(firstShape(b("a YouTube video"), tall)).toBe("16:9");
    expect(firstShape(b("YouTube Shorts"), s)).toBe("9:16");
    expect(firstShape(b("my LinkedIn feed"), tall)).toBe("1:1");
  });
  it("then the person's setting, then the style", () => {
    expect(firstShape(b(""), s, "1:1")).toBe("1:1");
    expect(firstShape(b(""), s, "auto")).toBe("16:9");
    expect(firstShape(b(""), tall)).toBe("9:16");
  });
});
