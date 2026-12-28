// The one command that runs everything:  npm start
//
// Installs packages if needed, writes .env, checks the tools, fetches the video browser and the models once, prepares
// the database, builds the site, then runs the site and the worker together. `npm run dev` does the same with live reload.
// `npm run practice` needs no OpenRouter key: a stand-in with fixed rules replies, and its videos live in data/practice.
import { execSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  dev = process.argv.includes("--dev"),
  practice = process.argv.includes("--practice"),
  setupOnly = process.argv.includes("--setup"),
  win = process.platform === "win32";
process.chdir(root);
const say = (s) => console.log(`\x1b[2m[setup]\x1b[0m ${s}`),
  stop = (s) => {
    console.error(`\n[setup] ${s}\n`);
    process.exit(1);
  };
const node = (script, args = [], o = {}) => {
  const r = spawnSync(process.execPath, [script, ...args], { stdio: "inherit", ...o });
  if (r.status !== 0) stop(`${script} did not finish. The message above says why.`);
};
const works = (cmd, args) => {
  try {
    return spawnSync(cmd, args, { windowsHide: true, timeout: 20_000 }).status === 0;
  } catch {
    return false;
  }
};

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 19))
  stop(`Node ${process.versions.node} is too old. Install Node 22.19 or newer from https://nodejs.org`);

const lock = join(root, "node_modules/.package-lock.json");
if (!existsSync(lock) || statSync(join(root, "package-lock.json")).mtimeMs > statSync(lock).mtimeMs + 1000) {
  say("Installing packages");
  execSync("npm install --no-fund --no-audit", {
    stdio: "inherit",
    env: { ...process.env, PUPPETEER_SKIP_DOWNLOAD: "1" },
  });
}

if (!existsSync(".env")) {
  copyFileSync(".env.example", ".env");
  say("Made .env from .env.example");
}
let text = readFileSync(".env", "utf8");
if (/^BETTER_AUTH_SECRET=\s*$/m.test(text)) {
  text = text.replace(/^BETTER_AUTH_SECRET=\s*$/m, `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`);
  writeFileSync(".env", text);
  say("Made a sign-in secret in .env");
}
process.loadEnvFile(".env");
const AI_PORT = process.env.FAKE_AI_PORT || "4020";
if (practice) {
  const data = process.env.DATA_DIR || "./data";
  Object.assign(process.env, {
    PRACTICE_MODE: "1",
    MODELS_DIR: process.env.MODELS_DIR || join(data, "models"),
    DATA_DIR: join(data, "practice"),
    DATABASE_URL: `file:${join(data, "practice/app.db").replaceAll("\\", "/")}`,
    OPENROUTER_API_KEY: "practice",
    OPENROUTER_BASE_URL: `http://127.0.0.1:${AI_PORT}/v1`,
  });
}

const ff = process.env.FFMPEG_PATH || "ffmpeg",
  fp = process.env.FFPROBE_PATH || "ffprobe";
if (!works(ff, ["-version"]) || !works(fp, ["-version"]))
  stop(
    `ffmpeg and ffprobe are needed.\n  Windows: winget install Gyan.FFmpeg   (or download a release build from https://www.gyan.dev/ffmpeg/builds/ and set FFMPEG_PATH and FFPROBE_PATH in .env)\n  Mac: brew install ffmpeg\n  Linux: sudo apt install ffmpeg`,
  );

const cache = join(
  process.env.HOME || process.env.USERPROFILE || "",
  ".cache/hyperframes/chrome/chrome-headless-shell",
);
if (!process.env.CHROME_PATH && !(existsSync(cache) && readdirSync(cache).length)) {
  say("Getting the browser that draws the videos, once");
  node("node_modules/hyperframes/bin/hyperframes.mjs", ["browser", "ensure"], {
    env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_NO_UPDATE_CHECK: "1" },
  });
}

const { ensureModels } = await import("./models.mjs");
await ensureModels({ log: say }).catch((e) => stop(e.message));
mkdirSync(process.env.DATA_DIR || "./data", { recursive: true });
say("Preparing the database");
for (const a of [["migrate", "deploy"], ["generate"]]) {
  const r = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...a], { encoding: "utf8" });
  if (r.status !== 0) stop(`Prisma ${a.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
}
if (!process.env.OPENROUTER_API_KEY)
  console.log(
    "\n[setup] OPENROUTER_API_KEY is empty in .env. The site opens, but it can't ask questions or plan videos until you add it. To look around without a key, run: npm run practice\n",
  );

/** Newest change in the site's own code, to know whether the last build is still good. */
const newest = (d) =>
  !existsSync(d)
    ? 0
    : readdirSync(d, { withFileTypes: true }).reduce(
        // The database client is written again on every start, so its age says nothing. The schema below does.
        (t, e) =>
          e.name === "generated"
            ? t
            : Math.max(t, e.isDirectory() ? newest(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs),
        0,
      );
if (!dev) {
  const id = ".next/BUILD_ID",
    built = existsSync(id) ? statSync(id).mtimeMs : 0;
  if (
    built <
    Math.max(
      newest("src"),
      newest("public"),
      newest("prisma"),
      statSync("next.config.ts").mtimeMs,
      statSync("package.json").mtimeMs,
    )
  ) {
    say("Building the site");
    node("node_modules/next/dist/bin/next", ["build"]);
  }
}
if (setupOnly) {
  say("Everything is ready. Run npm start.");
  process.exit(0);
}

const port = process.env.PORT || new URL(process.env.APP_URL || "http://localhost:3000").port || "3000",
  kids = [];
const start = (name, args, env = {}) => {
  const p = spawn(process.execPath, args, {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: { NEXT_TELEMETRY_DISABLED: "1", ...process.env, ...env },
  });
  kids.push(p);
  p.on("exit", (code) => {
    if (closing) return;
    if (name === "worker") {
      console.error(`[setup] The worker stopped (${code}). Starting it again.`);
      setTimeout(() => !closing && start(name, args, env), 1500);
    } else {
      console.error(`[setup] The site stopped (${code}).`);
      close(1);
    }
  });
};
let closing = false;
const close = (code = 0) => {
  if (closing) return;
  closing = true;
  for (const k of kids) {
    try {
      k.connected && k.send("stop");
    } catch {
      /* already gone */
    }
    setTimeout(() => k.kill(), win ? 400 : 100);
  }
  setTimeout(() => process.exit(code), 900);
};
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());
if (practice) start("stand-in", ["--import", "tsx", "tests/support/fake-ai.ts", AI_PORT]);
start("site", ["node_modules/next/dist/bin/next", dev ? "dev" : "start", "--port", port]);
start("worker", ["--import", "tsx", "src/worker/index.ts"], dev ? {} : { NODE_ENV: "production" });
console.log(`\n  Open http://localhost:${port}${practice ? "   (practice mode, not the real AI)" : ""}\n`);
