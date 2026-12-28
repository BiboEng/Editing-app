// Finds the headless Chrome that draws the videos, and opens a composed film in it before the slow render: this is
// where the sound cues come from and where text that is cut off or on a face is caught.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import type { SoundCue } from "./audio";

const EXE = process.platform === "win32" ? "chrome-headless-shell.exe" : "chrome-headless-shell";
export function chromePath(): string {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const base of [
    join(homedir(), ".cache/hyperframes/chrome/chrome-headless-shell"),
    join(homedir(), ".cache/puppeteer/chrome-headless-shell"),
  ]) {
    if (!existsSync(base)) continue;
    for (const v of readdirSync(base).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })))
      for (const d of existsSync(join(base, v)) ? readdirSync(join(base, v)) : []) {
        const p = join(base, v, d, EXE);
        if (existsSync(p)) return p;
      }
  }
  throw new Error("The video browser is not installed yet. Run: npx hyperframes browser ensure");
}

export interface AuditItem {
  kind: string;
  text: string;
  x: number;
  y: number;
  r: number;
  b: number;
  off: boolean;
  unsafe: boolean;
  face: number;
  clip: boolean;
}
export interface AuditFrame {
  t: number;
  face: { x: number; y: number; w: number; h: number } | null;
  items: AuditItem[];
}
export interface Check {
  cues: SoundCue[];
  frames: AuditFrame[];
  problems: string[];
}

/** Open a composed film, collect its sounds, and look at it at the given times. Footage is not loaded, so this is quick. */
export async function checkFilm(
  dir: string,
  times: number[],
  o: { shots?: (t: number) => string | null; w: number; h: number },
): Promise<Check> {
  const b = await puppeteer.launch({
    executablePath: chromePath(),
    headless: "shell",
    args: [
      "--allow-file-access-from-files",
      "--hide-scrollbars",
      "--disable-gpu",
      ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    ],
  });
  try {
    const p = await b.newPage(),
      errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String((e as Error).message ?? e)));
    p.on("console", (m) => {
      if (m.type() === "error" && !/ERR_FAILED|net::|Failed to load/.test(m.text())) errors.push(m.text());
    });
    await p.setViewport({ width: o.w, height: o.h });
    await p.setRequestInterception(true);
    p.on("request", (r) => {
      if (r.resourceType() === "media" || !/^(file|data|blob):/.test(r.url())) void r.abort();
      else void r.continue();
    });
    await p.goto(pathToFileURL(join(dir, "index.html")).href, { waitUntil: "domcontentloaded" });
    const err = await p.evaluate(async () => {
      const f = (window as any).__film;
      if (!f) return "the style never started";
      await f.ready.catch(() => {});
      return f.error ?? null;
    });
    if (err || errors.length) throw new Error(`The template failed: ${err ?? errors[0]}`);
    const cues = (await p.evaluate(() => (window as any).__film.cues)) as SoundCue[],
      frames: AuditFrame[] = [];
    for (const t of times) {
      frames.push((await p.evaluate((x) => (window as any).__film.audit(x), t)) as AuditFrame);
      const f = o.shots?.(t);
      if (f) await p.screenshot({ path: f as `${string}.png`, type: "png" });
    }
    if (errors.length) throw new Error(`The template failed: ${errors[0]}`);
    const problems = new Map<string, string>();
    for (const f of frames)
      for (const i of f.items) {
        const say = (k: string, m: string) =>
          problems.has(k + i.text) ||
          problems.set(k + i.text, `${m} at ${f.t.toFixed(2)}s: "${i.text}" (${i.x},${i.y} to ${i.r},${i.b})`);
        if (i.off) say("off", "runs off the frame");
        else if (i.unsafe) say("safe", "outside the safe area");
        if (i.clip) say("clip", "cut off by its box");
        if (i.face > 0.12) say("face", `covers ${(i.face * 100).toFixed(0)}% of the face`);
        if (i.kind !== "caption") continue;
        for (const g of f.items) {
          if (g.kind !== "graphic") continue;
          const w = Math.min(i.r, g.r) - Math.max(i.x, g.x),
            h = Math.min(i.b, g.b) - Math.max(i.y, g.y);
          if (w > 8 && h > 8 && w * h > 0.06 * (i.r - i.x) * (i.b - i.y)) say("card", "runs into a card");
        }
      }
    return { cues, frames, problems: [...problems.values()] };
  } finally {
    await b.close();
  }
}

/** Useful moments to look at: the middle of every caption line and the settled end of every scene. */
export const checkTimes = (film: {
  seconds: number;
  captions: { s: number; e: number }[];
  scenes: { s: number; e: number }[];
}) =>
  [
    ...new Set(
      [
        ...film.captions.map((c) => (c.s + c.e) / 2),
        ...film.scenes.flatMap((s) => [s.s + (s.e - s.s) * 0.45, Math.max(s.s, s.e - 0.32)]),
      ].map((t) => +Math.min(film.seconds - 0.05, Math.max(0, t)).toFixed(2)),
    ),
  ].sort((a, b) => a - b);
