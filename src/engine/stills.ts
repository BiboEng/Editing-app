// Finished frames without a full render: the exact footage frame is placed behind the graphics and photographed.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import { chromePath } from "./browser";
import { ffmpeg } from "./ff";

/** The moments worth looking at: late in each scene, topped up evenly when there are few scenes. */
export function stillTimes(film: { scenes: { s: number; e: number }[]; seconds: number }, n: number): number[] {
  let at = film.scenes.map((s) => s.s + (s.e - s.s) * 0.72);
  if (at.length > n) at = Array.from({ length: n }, (_, k) => at[Math.floor((k * at.length) / n)]!);
  while (at.length < n) at.push(((at.length + 0.35) * film.seconds) / (n + 1));
  return at.sort((x, y) => x - y);
}

/** Photograph a composed film folder at the given times. Returns the files, in order. */
export async function stills(
  dir: string,
  times: number[],
  out: string,
  o: { scale?: number; type?: "png" | "jpeg" } = {},
) {
  mkdirSync(out, { recursive: true });
  const html = readFileSync(join(dir, "index.html"), "utf8"),
    num = (k: string) => Number(new RegExp(`data-${k}="([\\d.]+)"`).exec(html)![1]),
    w = num("width"),
    h = num("height");
  const vids = [
    ...html.matchAll(
      /<video id="(v\d+)" src="([^"]+)"[^>]*data-start="([\d.]+)" data-duration="([\d.]+)" data-media-start="([\d.]+)"/g,
    ),
  ].map((m) => ({ id: m[1]!, src: m[2]!, s: +m[3]!, d: +m[4]!, from: +m[5]! }));
  const jobs = times.flatMap((t, k) =>
    vids
      .filter((v) => t >= v.s - 1e-4 && t < v.s + v.d)
      .map((v) => ({ k, v, t, file: join(out, `_${v.id}_${k}.${v.src.endsWith(".webm") ? "png" : "jpg"}`) })),
  );
  for (let i = 0; i < jobs.length; i += 6)
    await Promise.all(
      jobs
        .slice(i, i + 6)
        .map((j) =>
          ffmpeg(
            [
              ...(j.v.src.endsWith(".webm") ? ["-c:v", "libvpx-vp9"] : []),
              "-ss",
              Math.max(0, j.t - j.v.s + j.v.from).toFixed(4),
              "-i",
              join(dir, j.v.src),
              "-frames:v",
              "1",
              "-update",
              "1",
              ...(j.file.endsWith("png") ? ["-pix_fmt", "rgba"] : ["-q:v", "2"]),
              j.file,
            ],
            { timeout: 30 },
          ),
        ),
    );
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
    const p = await b.newPage();
    await p.setViewport({ width: w, height: h, deviceScaleFactor: o.scale ?? 1 });
    await p.setRequestInterception(true);
    p.on("request", (r) => (r.resourceType() === "media" ? void r.abort() : void r.continue()));
    p.on("pageerror", (e) => console.error("page error:", (e as Error).message));
    await p.goto(pathToFileURL(join(dir, "index.html")).href, { waitUntil: "domcontentloaded" });
    await p.evaluate(() => (window as any).__film.ready);
    const files: string[] = [];
    for (const [k, t] of times.entries()) {
      const pics = Object.fromEntries(
        vids.map((v) => {
          const j = jobs.find((x) => x.k === k && x.v === v);
          return [v.id, j ? pathToFileURL(j.file).href : null];
        }),
      );
      await p.evaluate(
        async (t, pics) => {
          for (const [id, src] of Object.entries(pics)) {
            let i = document.getElementById(id)! as HTMLImageElement;
            if (i.tagName === "VIDEO") {
              const m = document.createElement("img");
              m.id = id;
              i.replaceWith(m);
              i = m;
            }
            i.style.visibility = src ? "visible" : "hidden";
            if (src) {
              i.src = src;
              await i.decode().catch(() => {});
            }
          }
          (window as any).__film.render(t);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        },
        t,
        pics,
      );
      const f = join(out, `${String(k).padStart(2, "0")}_${t.toFixed(2)}.${o.type === "png" ? "png" : "jpg"}`);
      await p.screenshot({
        path: f as `${string}.png`,
        type: o.type ?? "jpeg",
        ...(o.type === "png" ? {} : { quality: 88 }),
      });
      files.push(f);
    }
    return files;
  } finally {
    await b.close();
  }
}

/** One picture holding many. `width` is the width of each. */
export async function sheet(files: string[], out: string, cols: number, width: number) {
  const n = files.length,
    rows = Math.ceil(n / cols),
    h = "ih*" + width + "/iw",
    args = files.flatMap((f) => ["-i", f]);
  const graph =
    files.map((_, i) => `[${i}:v]scale=${width}:-2,format=rgb24,setsar=1[p${i}]`).join(";") +
    ";" +
    (n === 1
      ? "[p0]copy[o]"
      : files.map((_, i) => `[p${i}]`).join("") +
        `xstack=inputs=${n}:fill=0x303030:layout=${files.map((_, i) => `${Array.from({ length: i % cols }, (_, c) => `w${c}`).join("+") || "0"}_${Array.from({ length: Math.floor(i / cols) }, (_, r) => `h${r * cols}`).join("+") || "0"}`).join("|")}[o]`);
  void h;
  void rows;
  await ffmpeg([...args, "-filter_complex", graph, "-map", "[o]", "-frames:v", "1", "-update", "1", "-q:v", "3", out], {
    timeout: 60,
  });
  return out;
}
