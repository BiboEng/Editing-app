// A fresh database for the unit tests, made with the real migrations.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

export default function setup() {
  rmSync(".tmp/unit", { recursive: true, force: true });
  mkdirSync(".tmp/unit/data", { recursive: true });
  const r = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: "file:./.tmp/unit/app.db" },
  });
  if (r.status !== 0) throw new Error(`The test database could not be made:\n${r.stdout}\n${r.stderr}`);
}
