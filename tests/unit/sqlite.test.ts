// The site and the worker write to one file at the same time. Nothing may fail or go missing.
import { spawn } from "node:child_process";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";

const FILE = ".tmp/unit/app.db",
  person = async (tag: string) => {
    const id = `${tag}${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    await db.user.create({ data: { id, name: "x", email: `${id}@example.test` } });
    return id;
  };
describe("one database, two processes", () => {
  it("does not mind another process writing in the middle of a transaction", async () => {
    const id = await person("a"),
      other = new Database(FILE, { timeout: 20 });
    let blocked = false;
    await db.$transaction(async (tx) => {
      await tx.user.findUnique({ where: { id } });
      try {
        other.prepare("update user set name='other' where id=?").run(id);
      } catch {
        blocked = true;
      }
      await tx.user.update({ where: { id }, data: { name: "mine" } });
    });
    expect(blocked).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id } })).name).toBe("mine");
    other.prepare("update user set name='later' where id=?").run(id);
    expect((await db.user.findUniqueOrThrow({ where: { id } })).name).toBe("later");
    other.close();
  });
  it("keeps other people's writes when a transaction is undone", async () => {
    const a = await person("b");
    let saved: Promise<string> | null = null,
      seen: string | undefined;
    await expect(
      db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: a }, data: { name: "never" } });
        saved = person("c");
        seen = (await db.user.findUniqueOrThrow({ where: { id: a } })).name;
        await new Promise((r) => setTimeout(r, 30));
        throw new Error("not enough credits");
      }),
    ).rejects.toThrow("not enough credits");
    const c = await saved!;
    expect(await db.user.count({ where: { id: c } })).toBe(1);
    expect(seen, "nobody sees unfinished work").toBe("x");
    expect((await db.user.findUniqueOrThrow({ where: { id: a } })).name).toBe("x");
  });
  it("gets through a busy minute without an error", async () => {
    const id = await person("d"),
      code = `const D=require("better-sqlite3"),d=new D(${JSON.stringify(FILE)},{timeout:8000}),q=d.prepare("update user set updatedAt=updatedAt where id=?");let n=0;const t=setInterval(()=>{for(let i=0;i<4;i++)q.run(${JSON.stringify(id)});if(++n>250){clearInterval(t);console.log("done")}},4)`;
    const child = spawn(process.execPath, ["-e", code]);
    let out = "";
    child.stdout.on("data", (b) => {
      out += b;
    });
    child.stderr.on("data", (b) => {
      out += b;
    });
    const ended = new Promise((r) => child.on("close", r));
    let n = 0;
    await Promise.all(
      Array.from({ length: 5 }, async (_, k) => {
        for (let i = 0; i < 16; i++) {
          await db.$transaction(async (tx) => {
            const u = await tx.user.findUniqueOrThrow({ where: { id } });
            await tx.user.update({ where: { id }, data: { name: String(Number(u.name === "x" ? 0 : u.name) + 1) } });
          });
          n++;
          if (k === 0) await db.user.count();
        }
      }),
    );
    await ended;
    expect(out.trim()).toBe("done");
    expect(n).toBe(80);
    expect((await db.user.findUniqueOrThrow({ where: { id } })).name, "no update was lost").toBe("80");
  });
});
