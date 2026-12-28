// What happens around a video: music that costs nothing, files that are added later, another style, and old uploads.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Brief, emptyBrief } from "@/ai/brief";
import { defaultPlan } from "@/engine/plan";
import { balance, grantSignup } from "@/lib/credits";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { answer, briefOf, chooseStyle, LATER, laterOptions, make, redo, send, tracksOf } from "@/lib/flow";
import { projectCards, projectView } from "@/lib/view";
import { cleanUp } from "@/worker/clean";
import { change, understandProject } from "@/worker/quick";

let n = 0;
const DIR = join(env.dataDir, "files");
const person = async () => {
  const id = `l${Date.now()}${n++}`;
  await db.user.create({ data: { id, name: "Test", email: `${id}@example.test` } });
  await grantSignup(id);
  return id;
};
/** A file as it is after it was listened to. */
async function file(
  userId: string,
  projectId: string,
  o: { seconds: number; talks?: boolean; audio?: boolean; name?: string; state?: string; at?: Date },
) {
  const k = `t${Date.now()}${n++}`,
    words = o.talks
      ? "This is what I want to say today. It takes a little while to explain."
          .split(" ")
          .map((text, i) => ({ text, s: i * 0.4 + 0.2, e: i * 0.4 + 0.5 }))
      : [];
  for (const d of ["uploads", "analysis"]) mkdirSync(join(DIR, d), { recursive: true });
  writeFileSync(join(DIR, `uploads/${k}.mp4`), "x");
  const a = await db.asset.create({
    data: {
      userId,
      projectId,
      name: o.name ?? "me.mp4",
      key: `uploads/${k}.mp4`,
      kind: o.audio ? "audio" : "video",
      bytes: 1,
      seconds: o.seconds,
      width: o.audio ? 0 : 1080,
      height: o.audio ? 0 : 1920,
      hasAudio: true,
      state: o.state ?? "ready",
      analysisKey: `analysis/${k}.json`,
      position: n,
      ...(o.at ? { createdAt: o.at } : {}),
    },
  });
  const asset = {
    id: a.id,
    name: a.name,
    path: "",
    kind: a.kind,
    w: a.width,
    h: a.height,
    fps: 30,
    seconds: a.seconds,
    hasAudio: true,
    hdr: false,
    role: o.talks ? "talk" : o.audio ? "voice" : "broll",
    faces: [],
    quiet: [],
  };
  writeFileSync(join(DIR, `analysis/${k}.json`), JSON.stringify({ asset, words, speech: !!o.talks, faceShare: 0 }));
  return a;
}
/** A project with one finished video of `seconds` in it. */
async function finished(style: string, seconds = 40) {
  const me = await person(),
    p = await db.project.create({
      data: { userId: me, state: "done", styleId: style, mode: "combine", title: "Mine" },
    }),
    talk = await file(me, p.id, { seconds, talks: true }),
    brief: Brief = {
      ...emptyBrief(),
      known: { platform: "TikTok" },
      answers: [{ topic: "goal", question: "Why?", answer: "To teach" }],
    },
    v = await db.video.create({ data: { projectId: p.id, title: "Mine", assetIds: JSON.stringify([talk.id]) } }),
    ver = await db.version.create({
      data: { videoId: v.id, number: 1, plan: JSON.stringify(defaultPlan(style, "9:16", 13)) },
    });
  await db.render.create({ data: { versionId: ver.id, shape: "1:1", state: "done", key: "videos/x.mp4" } });
  await db.project.update({ where: { id: p.id }, data: { brief: JSON.stringify(brief) } });
  await db.message.create({ data: { projectId: p.id, role: "assistant", kind: "video", text: "" } });
  return { me, p: p.id, v: v.id, talk };
}
const add = async (f: { me: string; p: string }, text: string, o: Parameters<typeof file>[2]) => {
  const a = await file(f.me, f.p, { ...o, state: "uploaded" });
  await send(f.p, f.me, text, [a.id]);
  await db.asset.update({ where: { id: a.id }, data: { state: "ready" } });
  return a;
};
const get = (id: string) => db.project.findUniqueOrThrow({ where: { id } }),
  jobs = (projectId: string, type: string) => db.job.findMany({ where: { projectId, type } }),
  last = (projectId: string) =>
    db.message.findFirstOrThrow({ where: { projectId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });

describe("background music", () => {
  it("costs nothing and is not a part of the picture", async () => {
    const me = await person(),
      p = await db.project.create({ data: { userId: me, state: "styles", mode: "combine" } }),
      talk = await file(me, p.id, { seconds: 44, talks: true }),
      song = await file(me, p.id, { seconds: 110, name: "song.mp4" });
    await db.project.update({
      where: { id: p.id },
      data: { brief: JSON.stringify({ ...emptyBrief(), music: song.id }) },
    });
    await chooseStyle(p.id, me, "big-word-app-cards");
    expect(
      JSON.parse((await db.message.findFirstOrThrow({ where: { projectId: p.id, kind: "confirm" } })).data).cost,
    ).toBe(1);
    await make(p.id, me);
    expect(await balance(me)).toBe(9);
    const v = await db.video.findFirstOrThrow({ where: { projectId: p.id } });
    expect(JSON.parse(v.assetIds)).toEqual([talk.id]);
    expect((await tracksOf(p.id, [{ i: 0, asset: talk.id, text: "a", s: 0, e: 1 }])).map((t) => t.id)).toEqual([
      song.id,
    ]);
  });
  it("added later goes under the finished video, with nothing left to ask", async () => {
    const f = await finished("product-launch-promo"),
      song = await add(f, "use this as the background music", { seconds: 110, name: "Interstellar.mp4" });
    await understandProject(f.p, { later: true });
    const [job] = await jobs(f.p, "change");
    expect(JSON.parse(job!.payload)).toMatchObject({ videoId: f.v, music: song.id });
    expect((await get(f.p)).state).toBe("done");
    expect(briefOf(await get(f.p)).known.platform).toBe("TikTok");
    // The AI is not connected in these tests, and this still has to work.
    await change(f.p, { videoId: f.v, request: "use this as the background music", music: song.id });
    const two = await db.version.findFirstOrThrow({ where: { videoId: f.v, number: 2 } });
    expect(JSON.parse(two.plan!).music.asset).toBe(song.id);
    expect(two.summary).toMatch(/Interstellar.*plays as the background music/);
    expect(briefOf(await get(f.p)).music).toBe(song.id);
  });
});

describe("a clip added to a finished video", () => {
  it("is put in straight away when that was asked and is free", async () => {
    const f = await finished("product-launch-promo", 30),
      clip = await add(f, "add this clip", { seconds: 10 });
    await understandProject(f.p, { later: true });
    const v = await db.video.findUniqueOrThrow({
      where: { id: f.v },
      include: { versions: { include: { renders: true } } },
    });
    expect(JSON.parse(v.assetIds)).toEqual([f.talk.id, clip.id]);
    expect(v.versions).toHaveLength(2);
    const two = v.versions.find((x) => x.number === 2)!;
    expect(two.renders[0]).toMatchObject({ shape: "1:1", cost: 0 });
    const b = briefOf(await get(f.p));
    expect(b.answers[0]!.answer).toBe("To teach");
    expect(b.description).toBe("add this clip");
    expect(await balance(f.me)).toBe(10);
  });
  it("asks first when it costs something, with the price on the button, and charges only the extra", async () => {
    const f = await finished("product-launch-promo", 50);
    await add(f, "add this clip", { seconds: 40 });
    await understandProject(f.p, { later: true });
    const q = await db.message.findFirstOrThrow({ where: { projectId: f.p, kind: "question" } });
    expect(JSON.parse(q.data).options).toEqual(laterOptions(1));
    expect(await balance(f.me)).toBe(10);
    const click = () => answer(f.p, f.me, q.id, laterOptions(1)[1]!);
    await Promise.all([click(), click()]);
    expect(await balance(f.me)).toBe(9);
    expect(await db.version.count({ where: { videoId: f.v } })).toBe(2);
  });
  it("can become a video of its own, and where it goes is still known", async () => {
    const f = await finished("product-launch-promo", 50);
    await add(f, "", { seconds: 40 });
    await understandProject(f.p, { later: true });
    await answer(f.p, f.me, null, LATER.fresh);
    const b = briefOf(await get(f.p));
    expect(b.known.platform).toBe("TikTok");
    expect(b.before).toBeUndefined();
    expect(await jobs(f.p, "understand")).toHaveLength(1);
    expect(await db.version.count({ where: { videoId: f.v } })).toBe(1);
  });
  it("needs another style when this one can't show it", async () => {
    const f = await finished("chrome-serif-text", 30);
    await add(f, "add this clip", { seconds: 10 });
    expect(await redo(f.p)).toBe(false);
    expect(await db.version.count({ where: { videoId: f.v } })).toBe(1);
  });
});

it("waits when a file is added while the video is still being made", async () => {
  const f = await finished("product-launch-promo", 30);
  await db.render.updateMany({ where: { version: { videoId: f.v } }, data: { state: "working" } });
  await add(f, "add this clip", { seconds: 10 });
  await expect(understandProject(f.p, { later: true })).rejects.toMatchObject({ name: "Wait" });
  expect(await db.version.count({ where: { videoId: f.v } })).toBe(1);
  await db.render.updateMany({ where: { version: { videoId: f.v } }, data: { state: "done" } });
  await understandProject(f.p, { later: true });
  expect(await db.version.count({ where: { videoId: f.v } })).toBe(2);
});

describe("another style for a finished video", () => {
  it("doesn't count a song that was joined as a clip before it became the music", async () => {
    const f = await finished("product-launch-promo"),
      song = await file(f.me, f.p, { seconds: 110 }),
      can = async () => (await projectView(f.p, f.me)).styles;
    await db.video.update({ where: { id: f.v }, data: { assetIds: JSON.stringify([f.talk.id, song.id]) } });
    expect(await can()).not.toContain("chrome-serif-text");
    const plan = defaultPlan("product-launch-promo", "9:16", 13);
    plan.music.asset = song.id;
    await db.version.updateMany({ where: { videoId: f.v }, data: { plan: JSON.stringify(plan) } });
    expect(await can()).toContain("chrome-serif-text");
    await chooseStyle(f.p, f.me, "chrome-serif-text");
    expect(briefOf(await get(f.p)).music).toBe(song.id);
  });
  it("is one free change, once, and keeps the shape", async () => {
    const f = await finished("product-launch-promo");
    expect((await projectView(f.p, f.me)).styles).toContain("big-word-app-cards");
    await Promise.all([1, 2].map(() => chooseStyle(f.p, f.me, "big-word-app-cards", f.v).catch(() => {})));
    const all = await db.version.findMany({ where: { videoId: f.v }, include: { renders: true } });
    expect(all).toHaveLength(2);
    expect(all.find((x) => x.number === 2)!.renders[0]).toMatchObject({ shape: "1:1", cost: 0 });
    expect((await projectView(f.p, f.me)).videos[0]!.freeLeft).toBe(env.freeChanges - 1);
  });
  it("says so when a style only uses the voice", async () => {
    const me = await person(),
      p = await db.project.create({ data: { userId: me, state: "styles", mode: "combine" } });
    await file(me, p.id, { seconds: 20, talks: true });
    await chooseStyle(p.id, me, "product-launch-promo");
    expect((await db.message.findFirstOrThrow({ where: { projectId: p.id, kind: "confirm" } })).text).toMatch(
      /won't be seen/,
    );
    await chooseStyle(p.id, me, "big-word-app-cards"); // changing your mind is fine
    expect((await get(p.id)).styleId).toBe("big-word-app-cards");
  });
});

it("answers right away when a change is asked for while a video is being made", async () => {
  const f = await finished("product-launch-promo");
  await db.project.update({ where: { id: f.p }, data: { state: "working" } });
  await send(f.p, f.me, "make the captions bigger", []);
  expect((await last(f.p)).role).toBe("assistant");
  expect((await last(f.p)).text).toMatch(/as soon as/);
  expect(await jobs(f.p, "change")).toHaveLength(1);
});

it("past projects never call a failed or stopped video finished", async () => {
  for (const [state, shown] of [
    ["failed", "failed"],
    ["cancelled", "stopped"],
    ["done", "done"],
  ] as const) {
    const f = await finished("product-launch-promo");
    await db.render.updateMany({ where: { version: { videoId: f.v } }, data: { state } });
    expect((await projectCards(f.me))[0]!.state).toBe(shown);
  }
});

it("clears uploads nobody sent after a week, and nothing else", async () => {
  const me = await person(),
    p = await db.project.create({ data: { userId: me } }),
    old = new Date(Date.now() - 8 * 86_400_000),
    gone = await file(me, p.id, { seconds: 5, state: "uploaded", at: old }),
    recent = await file(me, p.id, { seconds: 5, state: "uploaded" }),
    sent = await file(me, p.id, { seconds: 5, state: "ready", at: old });
  expect((await projectCards(me))[0]).toMatchObject({ id: p.id, state: "new" });
  await cleanUp();
  const left = (await db.asset.findMany({ where: { projectId: p.id } })).map((a) => a.id);
  expect(left.sort()).toEqual([recent.id, sent.id].sort());
  expect(left).not.toContain(gone.id);
});
