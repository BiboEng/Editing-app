// Records the sample footage in `samples/` as real video files:  npx tsx scripts/samples.ts [name,name]
// Everything in it was drawn for this project, so it can be shown in public. Used by the previews and by the tests.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import { chromePath } from "../src/engine/browser";
import { FFMPEG } from "../src/engine/ff";

export const SAMPLES: Record<string, { page: string; w: number; h: number; seconds: number; still?: boolean }> = {
  screen: { page: "screen.html", w: 1600, h: 900, seconds: 18 },
  footage: { page: "footage.html", w: 1080, h: 1920, seconds: 16 },
  presenter: { page: "presenter.html", w: 1080, h: 1440, seconds: 15 },
  "presenter-wide": { page: "presenter.html?wide", w: 1920, h: 1080, seconds: 15 },
  // The exact mask of the drawn person, and the room without them.
  "presenter-mask": { page: "presenter.html?mask", w: 1080, h: 1440, seconds: 15 },
  "presenter-wide-mask": { page: "presenter.html?wide&mask", w: 1920, h: 1080, seconds: 15 },
  "presenter-room": { page: "presenter.html?room", w: 1080, h: 1440, seconds: 15, still: true },
  "presenter-wide-room": { page: "presenter.html?wide&room", w: 1920, h: 1080, seconds: 15, still: true },
};
const OUT = resolve("data/samples");
/** Where a sample is, recording it first if needed. */
export async function sample(name: keyof typeof SAMPLES & string, again = false) {
  const s = SAMPLES[name]!,
    out = join(OUT, `${name}.mp4`);
  if (existsSync(out) && !again) return out;
  mkdirSync(OUT, { recursive: true });
  const n = Math.round(s.seconds * 30),
    lanes = 3,
    b = await puppeteer.launch({
      executablePath: chromePath(),
      headless: "shell",
      args: [
        "--allow-file-access-from-files",
        "--hide-scrollbars",
        ...(process.platform === "linux" ? ["--no-sandbox"] : []),
      ],
    });
  try {
    const [file, query] = s.page.split("?"),
      url = pathToFileURL(resolve("samples", file!)).href + (query ? `?${query}` : ""),
      pages = await Promise.all(
        Array.from({ length: lanes }, async () => {
          const p = await b.newPage();
          await p.setViewport({ width: s.w, height: s.h });
          await p.goto(url);
          await p.evaluate(async () => {
            await document.fonts.ready;
            await (window as any).ready;
          });
          return p;
        }),
      );
    const ff = spawn(
        FFMPEG,
        [
          "-v",
          "error",
          "-y",
          "-f",
          "image2pipe",
          "-framerate",
          "30",
          "-c:v",
          "mjpeg",
          "-i",
          "-",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "16",
          "-preset",
          "fast",
          "-g",
          "30",
          "-movflags",
          "+faststart",
          out,
        ],
        { stdio: ["pipe", "inherit", "inherit"] },
      ),
      done = new Promise<void>((ok, no) => ff.on("close", (c) => (c ? no(new Error("ffmpeg failed")) : ok())));
    let one: Uint8Array | null = null;
    const shot = async (k: number) => {
      if (s.still && one) return one;
      const p = pages[k % lanes]!;
      await p.evaluate((t) => (window as any).at(t), k / 30);
      const f = await p.screenshot({ type: "jpeg", quality: 94 });
      if (s.still) one = f;
      return f;
    };
    for (let k = 0; k < n; k += lanes)
      for (const f of await Promise.all(Array.from({ length: Math.min(lanes, n - k) }, (_, i) => shot(k + i))))
        if (!ff.stdin.write(f)) await new Promise((r) => ff.stdin.once("drain", r));
    ff.stdin.end();
    await done;
    return out;
  } finally {
    await b.close();
  }
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/samples.ts")) {
  for (const n of process.argv[2]?.split(",") ?? Object.keys(SAMPLES)) {
    const t = Date.now();
    console.log(await sample(n, true), ((Date.now() - t) / 1000).toFixed(0) + "s");
  }
  process.exit(0);
}
