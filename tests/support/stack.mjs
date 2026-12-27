// Starts the whole site for tests on its own ports, database and folder:  node tests/support/stack.mjs [--dev]
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const dev = process.argv.includes("--dev"),
  keep = process.argv.includes("--keep"),
  dir = process.env.E2E_DIR ?? ".tmp/e2e",
  port = process.env.E2E_PORT ?? "3100",
  ai = process.env.FAKE_AI_PORT ?? "4010",
  real = process.env.E2E_REAL_AI === "1";
const env = {
  ...process.env,
  DATABASE_URL: `file:./${dir}/app.db`,
  DATA_DIR: `./${dir}`,
  MODELS_DIR: process.env.MODELS_DIR ?? "./data/models",
  APP_URL: `http://localhost:${port}`,
  BETTER_AUTH_SECRET: "a-secret-used-only-by-the-tests-000000",
  AUTH_RATE_LIMIT: "off",
  RATE_LIMITS: "off",
  ...(real
    ? {}
    : { OPENROUTER_API_KEY: "test-key-not-real", OPENROUTER_BASE_URL: `http://127.0.0.1:${ai}/v1`, FAKE_AI_PORT: ai }),
};
if (!keep) rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const m = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
  env,
  encoding: "utf8",
});
if (m.status !== 0) {
  console.error(m.stdout, m.stderr);
  process.exit(1);
}
const kids = [],
  run = (name, args, extra = {}) => {
    const p = spawn(process.execPath, args, { env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
    kids.push(p);
    for (const s of [p.stdout, p.stderr])
      s.on("data", (b) => {
        for (const l of b.toString().split("\n")) if (l.trim()) console.log(`${name.padEnd(6)} ${l}`);
      });
    p.on("exit", (c) => console.log(`${name} exited ${c}`));
    return p;
  };
if (!real) run("ai", ["--import", "tsx", "tests/support/fake-ai.ts", ai]);
run("site", ["node_modules/next/dist/bin/next", dev ? "dev" : "start", "--port", port]);
run("worker", ["--import", "tsx", "src/worker/index.ts"]);
const stop = () => {
  for (const k of kids) k.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
