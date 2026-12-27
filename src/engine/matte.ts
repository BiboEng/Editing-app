// The speaker cut out of the background, on any machine. MODNet (Apache-2.0), run on the CPU, or on the graphics
// chip through DirectML on Windows when that works.
import { join } from "node:path";
import { ffmpeg, readFrames, type RunOptions } from "./ff";
import { MODELS } from "./paths";
import { ort } from "./onnx";
import type { Base, Rect } from "./picture";
import { FPS } from "./plan";

export interface Window { s: number; e: number }
/** `rect` is where the cutout sits in the edited picture. `parts` are its files, each with the time it starts. */
export interface Cutout { rect: Rect; parts: { file: string; s: number; e: number }[] }

const EP = (process.env.MATTE_DEVICE || (process.platform === "win32" ? "dml" : "cpu")).toLowerCase();
async function open(): Promise<{ s: ort.InferenceSession; ep: string }> {
  const path = join(MODELS, "modnet/model.onnx"), base = { graphOptimizationLevel: "all" as const, logSeverityLevel: 3 as const };
  if (EP !== "cpu") { try { return { s: await ort.InferenceSession.create(path, { ...base, executionProviders: [EP] }), ep: EP }; } catch { /* no usable graphics chip: the CPU does it */ } }
  return { s: await ort.InferenceSession.create(path, { ...base, executionProviders: ["cpu"] }), ep: "cpu" };
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2), by32 = (n: number) => Math.max(32, Math.round(n / 32) * 32);

/** Join windows that nearly touch and put each edge on a frame. */
export function mergeWindows(ws: Window[], total: number, gap = 0.4): Window[] {
  const s = ws.filter((w) => w.e > w.s).map((w) => ({ s: Math.max(0, w.s), e: Math.min(total, w.e) })).sort((a, b) => a.s - b.s), out: Window[] = [];
  for (const w of s) { const p = out.at(-1); if (p && w.s - p.e < gap) p.e = Math.max(p.e, w.e); else out.push({ ...w }); }
  return out.map((w) => ({ s: Math.floor(w.s * FPS + 1e-6) / FPS, e: Math.ceil(w.e * FPS - 1e-6) / FPS }));
}

/** Where to look: "head" keeps the head and shoulders, "person" the whole frame. */
export function cutRect(base: Base, kind: "head" | "person"): Rect {
  const f = base.faces.filter((r): r is Rect => !!r);
  if (kind === "person" || !f.length) return { x: 0, y: 0, w: base.w, h: base.h };
  const x0 = Math.min(...f.map((r) => r.x - r.w * 1.25)), x1 = Math.max(...f.map((r) => r.x + r.w * 2.25)), y1 = Math.max(...f.map((r) => r.y + r.h * 1.95));
  const x = Math.max(0, Math.floor(x0 / 2) * 2), w = even(Math.min(base.w, x1) - x), h = even(Math.min(base.h, y1));
  return { x, y: 0, w: Math.min(w, base.w - x), h };
}

/**
 * The room without the speaker, as one soft still. Where the person stood is filled from the wall around them, coarse
 * first and then finer, so no ghost of the face is left behind a cutout.
 */
export async function emptyRoom(base: Base, seconds: number, dir: string, o: RunOptions = {}): Promise<{ file: string; w: number; h: number }> {
  const short = Math.min(base.w, base.h), z = Math.min(1, 512 / short), mw = by32(base.w * z), mh = by32(base.h * z), { s } = await open(), px = mw * mh, col = new Float32Array(px * 3), wt = new Float32Array(px), shots = 5;
  try {
    for await (const f of readFrames(base.file, mw, mh, `fps=${(shots / Math.max(1, seconds)).toFixed(5)},scale=${mw}:${mh}:flags=area`, { signal: o.signal })) {
      const x = new Float32Array(3 * px); for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) x[c * px + i] = f[i * 3 + c]! / 127.5 - 1;
      const a = (await s.run({ input: new ort.Tensor("float32", x, [1, 3, mh, mw]) })).output!.data as Float32Array;
      // A little more than the person is left out: hair edges and shadows would tint the wall.
      const grow = new Float32Array(px), R = 7; for (let y = 0; y < mh; y++) for (let q = 0; q < mw; q++) { let m = 0; for (let d = -R; d <= R; d += R) for (let e = -R; e <= R; e += R) { const yy = Math.min(mh - 1, Math.max(0, y + d)), xx = Math.min(mw - 1, Math.max(0, q + e)); m = Math.max(m, a[yy * mw + xx]!); } grow[y * mw + q] = m; }
      for (let i = 0; i < px; i++) { const w = Math.max(0, 1 - grow[i]! * 1.6) ** 2; wt[i]! += w; for (let c = 0; c < 3; c++) col[i * 3 + c]! += f[i * 3 + c]! * w; }
    }
  } finally { await s.release().catch(() => {}); }
  type L = { w: number; h: number; c: Float32Array; a: Float32Array };
  const down = (l: L): L => { const w = Math.max(1, l.w >> 1), h = Math.max(1, l.h >> 1), c = new Float32Array(w * h * 3), a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { let t = 0; for (let d = 0; d < 2; d++) for (let e = 0; e < 2; e++) { const i = Math.min(l.h - 1, y * 2 + d) * l.w + Math.min(l.w - 1, q * 2 + e); t += l.a[i]!; for (let k = 0; k < 3; k++) c[(y * w + q) * 3 + k]! += l.c[i * 3 + k]!; } a[y * w + q] = t; } return { w, h, c, a }; };
  const levels: L[] = [{ w: mw, h: mh, c: col, a: wt }]; while (levels.at(-1)!.w > 4 && levels.at(-1)!.h > 4) levels.push(down(levels.at(-1)!));
  let up: { w: number; h: number; c: Float32Array } | null = null;
  for (const l of [...levels].reverse()) { const out = new Float32Array(l.w * l.h * 3); for (let y = 0; y < l.h; y++) for (let q = 0; q < l.w; q++) { const i = y * l.w + q, a = l.a[i]!, k = Math.min(1, a / 0.6); for (let c = 0; c < 3; c++) { let v = 0; if (up) { const fy = Math.min(up.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5)), fx = Math.min(up.w - 1, Math.max(0, (q + 0.5) / 2 - 0.5)), y0 = Math.floor(fy), x0 = Math.floor(fx), y1 = Math.min(up.h - 1, y0 + 1), x1 = Math.min(up.w - 1, x0 + 1), g = (yy: number, xx: number) => up!.c[(yy * up!.w + xx) * 3 + c]!; v = (g(y0, x0) * (1 - fx + x0) + g(y0, x1) * (fx - x0)) * (1 - fy + y0) + (g(y1, x0) * (1 - fx + x0) + g(y1, x1) * (fx - x0)) * (fy - y0); } out[i * 3 + c] = a > 1e-4 ? (l.c[i * 3 + c]! / a) * k + v * (1 - k) : v; } } up = { w: l.w, h: l.h, c: out }; }
  const raw = Buffer.from(Uint8Array.from(up!.c, (v) => Math.max(0, Math.min(255, Math.round(v))))), file = join(dir, "room.jpg");
  await ffmpeg(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${mw}x${mh}`, "-i", "pipe:0", "-vf", `gblur=sigma=${(Math.min(mw, mh) * 0.014).toFixed(1)},scale=${even(base.w * 0.6)}:-2:flags=bicubic,noise=alls=3:allf=u`, "-frames:v", "1", "-update", "1", "-q:v", "3", file], { ...o, input: (async function* () { yield raw; })() });
  return { file, w: mw, h: mh };
}

export async function cutOut(base: Base, windows: Window[], kind: "head" | "person", dir: string, o: RunOptions & { onFrame?: (done: number, all: number) => void } = {}): Promise<Cutout> {
  const rect = cutRect(base, kind), short = Math.min(base.w, base.h), z = Math.min(1, 512 / short), mw = by32(base.w * z), mh = by32(base.h * z), { s, ep } = await open();
  const all = windows.reduce((n, w) => n + Math.round((w.e - w.s) * FPS), 0); let done = 0;
  const parts: Cutout["parts"] = [];
  try {
    for (const [k, w] of windows.entries()) {
      const n = Math.round((w.e - w.s) * FPS), file = join(dir, `cut${k}.webm`), from = w.s;
      const mattes = async function* () {
        let prev: Float32Array | null = null, prevLuma: Float32Array | null = null;
        for await (const f of readFrames(base.file, mw, mh, `trim=start=${(from - 0.001).toFixed(4)}:end=${(w.e + 0.05).toFixed(4)},setpts=PTS-STARTPTS,scale=${mw}:${mh}:flags=area`, { signal: o.signal })) {
          if (o.signal?.aborted) return;
          const px = mw * mh, x = new Float32Array(3 * px), luma = new Float32Array(px);
          for (let i = 0; i < px; i++) { const r = f[i * 3]!, g = f[i * 3 + 1]!, b = f[i * 3 + 2]!; x[i] = r / 127.5 - 1; x[px + i] = g / 127.5 - 1; x[2 * px + i] = b / 127.5 - 1; luma[i] = 0.299 * r + 0.587 * g + 0.114 * b; }
          const a = (await s.run({ input: new ort.Tensor("float32", x, [1, 3, mh, mw]) })).output!.data as Float32Array, out = Buffer.allocUnsafe(px), cur = new Float32Array(px);
          for (let i = 0; i < px; i++) {
            let v = Math.min(1, Math.max(0, (a[i]! - 0.06) / 0.88));
            // Where the picture did not change, the edge should not either: this takes the flicker out of hair.
            if (prev) { const still = Math.max(0, 1 - Math.abs(luma[i]! - prevLuma![i]!) / 14); v += (prev[i]! - v) * 0.55 * still; }
            cur[i] = v; out[i] = Math.round(v * 255);
          }
          prev = cur; prevLuma = luma; done++; o.onFrame?.(done, all);
          yield out;
        }
      };
      // Colour and matte are joined frame by frame. The matte edge is pulled in a touch so no old background shows.
      await ffmpeg([
        "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${mw}x${mh}`, "-r", String(FPS), "-i", "pipe:0", "-i", base.file,
        "-filter_complex", `[0:v]scale=${base.w}:${base.h}:flags=bicubic,erosion=threshold0=40,gblur=sigma=0.8,crop=${rect.w}:${rect.h}:${rect.x}:${rect.y},setpts=N[m];[1:v]trim=start=${(from - 0.001).toFixed(4)}:end=${(w.e + 0.05).toFixed(4)},crop=${rect.w}:${rect.h}:${rect.x}:${rect.y},format=yuv444p,setpts=N[c];[c][m]alphamerge,format=yuva420p,setpts=N/${FPS}/TB[v]`,
        "-map", "[v]", "-frames:v", String(n), "-r", String(FPS), "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-deadline", "realtime", "-cpu-used", "7", "-row-mt", "1", "-crf", "20", "-b:v", "0", "-g", "30", file,
      ], { ...o, input: mattes(), idle: 180 });
      parts.push({ file, s: w.s, e: w.e });
    }
  } finally { await s.release().catch(() => {}); }
  void ep;
  return { rect, parts };
}
