// Money rules: nobody is charged twice, a failed video costs nothing, and nobody can spend what they don't have.
import { beforeEach, describe, expect, it } from "vitest";
import { balance, changeCost, charge, creditsFor, giveBack, grantSignup, hold, NotEnoughCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { costOf } from "@/lib/flow";

let n = 0;
const person = async () => {
  const id = `u${Date.now()}${n++}`;
  await db.user.create({ data: { id, name: "Test", email: `${id}@example.test` } });
  return id;
};
const take = (user: string, render: string, amount: number) =>
  db.$transaction((tx) => hold(tx, user, render, amount, "Video"));
let me = "";
beforeEach(async () => {
  me = await person();
  await grantSignup(me);
});

describe("what things cost", () => {
  it("is one credit for each started minute", () => {
    expect([1, 30, 60, 60.04, 60.2, 61, 119.9, 120, 121].map(creditsFor)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3]);
  });
  it("adds files up when they become one video, and rounds each one when they stay separate", () => {
    const f = [{ seconds: 20 }, { seconds: 25 }];
    expect(costOf(f, null)).toBe(1);
    expect(costOf(f, "combine")).toBe(1);
    expect(costOf(f, "separate")).toBe(2);
  });
  it("gives the first two changes away", () => {
    expect([0, 1, 2, 3].map(changeCost)).toEqual([0, 0, 1, 1]);
  });
});

describe("the ledger", () => {
  it("gives ten credits once, however often it is asked", async () => {
    await grantSignup(me);
    await Promise.all([grantSignup(me), grantSignup(me)]);
    expect(await balance(me)).toBe(10);
  });
  it("keeps the credits when the video is finished", async () => {
    await take(me, `${me}-r1`, 3);
    expect(await balance(me)).toBe(7);
    await charge(`${me}-r1`);
    expect(await balance(me)).toBe(7);
  });
  it("returns them when it fails, once", async () => {
    await take(me, `${me}-r1`, 3);
    await Promise.all([giveBack(`${me}-r1`), giveBack(`${me}-r1`), giveBack(`${me}-r1`)]);
    expect(await balance(me)).toBe(10);
  });
  it("cannot return what was already charged, or charge what was returned", async () => {
    await take(me, `${me}-a`, 2);
    await charge(`${me}-a`);
    expect(await giveBack(`${me}-a`)).toBe(false);
    expect(await balance(me)).toBe(8);
    await take(me, `${me}-b`, 2);
    await giveBack(`${me}-b`);
    expect(await charge(`${me}-b`)).toBe(false);
    expect(await balance(me)).toBe(8);
  });
  it("holds a render only once", async () => {
    await take(me, `${me}-r1`, 1);
    await expect(take(me, `${me}-r1`, 1)).rejects.toThrow();
    expect(await balance(me)).toBe(9);
  });
  it("refuses to go below zero, even with many starts at once", async () => {
    const all = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => take(me, `${me}-x${i}`, 3)));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(await balance(me)).toBe(1);
    await expect(take(me, `${me}-y`, 2)).rejects.toBeInstanceOf(NotEnoughCredits);
    expect(await db.creditEntry.count({ where: { key: `hold:${me}-y` } })).toBe(0);
  });
  it("never edits or removes a row", async () => {
    await take(me, `${me}-r1`, 1);
    await giveBack(`${me}-r1`);
    const rows = await db.creditEntry.findMany({ where: { userId: me }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.kind, r.amount])).toEqual([
      ["grant", 10],
      ["hold", -1],
      ["return", 1],
    ]);
  });
});
