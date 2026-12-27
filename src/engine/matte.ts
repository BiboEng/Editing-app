// The speaker cut out of the background, on any machine. MODNet (Apache-2.0), run on the CPU, or on the graphics
// chip through DirectML on Windows when that works.
import { join } from "node:path";
import type { FaceAt } from "./faces";
import { ffmpeg, readFrames, type RunOptions } from "./ff";
import { MODELS } from "./paths";
import { ort } from "./onnx";
import type { Base, Rect } from "./picture";
import { FPS } from "./plan";

export interface Window {
  s: number;
  e: number;
}
/** `rect` is where the cutout sits in the edited picture. `parts` are its files, each with the time it starts. */
export interface Cutout {
  rect: Rect;
  parts: { file: string; s: number; e: number }[];
}

const EP = (process.env.MATTE_DEVICE || (process.platform === "win32" ? "dml" : "cpu")).toLowerCase();
async function open(): Promise<{ s: ort.InferenceSession; ep: string }> {
  const path = join(MODELS, "modnet/model.onnx"),
    base = { graphOptimizationLevel: "all" as const, logSeverityLevel: 3 as const };
  if (EP !== "cpu") {
    try {
      return { s: await ort.InferenceSession.create(path, { ...base, executionProviders: [EP] }), ep: EP };
    } catch {
      /* no usable graphics chip: the CPU does it */
    }
  }
  return { s: await ort.InferenceSession.create(path, { ...base, executionProviders: ["cpu"] }), ep: "cpu" };
}

/** Picture and mask must count time in the same unit. Without this the mask stands still on its first frame while the person moves on. */
const CLOCK = `settb=1/${FPS},setpts=N`;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2),
  by32 = (n: number) => Math.max(32, Math.round(n / 32) * 32);

/** One picture through the model: how much of the person is in each pixel, 0 to 1. */
async function matteOf(s: ort.InferenceSession, f: Buffer, mw: number, mh: number) {
  const px = mw * mh,
    x = new Float32Array(3 * px);
  for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) x[c * px + i] = f[i * 3 + c]! / 127.5 - 1;
  return (await s.run({ input: new ort.Tensor("float32", x, [1, 3, mh, mw]) })).output!.data as Float32Array;
}

/** How far hair or a hat rises above the found face, as a part of the face's height, from four moments. Titles stay clear of it. */
export async function hairAbove(
  file: string,
  size: { w: number; h: number; seconds: number },
  faces: FaceAt[],
  o: RunOptions = {},
): Promise<number | null> {
  const seen = faces.filter((f) => f.box),
    z = Math.min(1, 512 / Math.min(size.w, size.h)),
    mw = by32(size.w * z),
    mh = by32(size.h * z),
    got: number[] = [];
  if (!seen.length) return null;
  const { s } = await open();
  try {
    for (const part of [0.15, 0.38, 0.62, 0.85]) {
      const t = part * size.seconds,
        b = seen.reduce((a, c) => (Math.abs(c.t - t) < Math.abs(a.t - t) ? c : a)).box!;
      for await (const f of readFrames(file, mw, mh, `scale=${mw}:${mh}:flags=area`, {
        pre: ["-ss", t.toFixed(2)],
        signal: o.signal,
      })) {
        const a = await matteOf(s, f, mw, mh),
          x0 = Math.floor((b.x + b.w * 0.2) * mw),
          x1 = Math.ceil((b.x + b.w * 0.8) * mw);
        let y = Math.max(1, Math.round((b.y + b.h * 0.2) * mh));
        const person = (row: number) => {
          let n = 0;
          for (let x = x0; x < x1; x++) if (a[row * mw + x]! > 0.5) n++;
          return n > (x1 - x0) * 0.4;
        };
        while (y > 0 && person(y - 1)) y--;
        got.push((b.y * mh - y) / (b.h * mh));
        break;
      }
    }
  } finally {
    await s.release().catch(() => {});
  }
  got.sort((a, b) => a - b);
  const mid = got[Math.floor(got.length / 2)];
  return mid === undefined ? null : Math.min(1.3, Math.max(0.15, mid));
}

/** The same cut for a clip that brings its own mask, such as a drawn person. `mask` is cut and cropped like the picture. */
export async function cutGiven(
  base: Base,
  mask: Base,
  windows: Window[],
  kind: "head" | "person",
  dir: string,
  o: RunOptions = {},
): Promise<Cutout> {
  const rect = cutRect(base, kind),
    parts: Cutout["parts"] = [],
    box = `crop=${rect.w}:${rect.h}:${rect.x}:${rect.y}`;
  for (const [k, w] of windows.entries()) {
    const n = Math.round((w.e - w.s) * FPS),
      file = join(dir, `cut${k}.webm`),
      span = `trim=start=${(w.s - 0.001).toFixed(4)}:end=${(w.e + 0.05).toFixed(4)}`;
    await ffmpeg(
      [
        "-i",
        base.file,
        "-i",
        mask.file,
        "-filter_complex",
        `[0:v]${span},${box},format=yuv444p,${CLOCK}[c];[1:v]${span},${box},format=gray,${CLOCK}[m];[c][m]alphamerge,format=yuva420p[v]`,
        "-map",
        "[v]",
        "-frames:v",
        String(n),
        "-r",
        String(FPS),
        "-c:v",
        "libvpx-vp9",
        "-pix_fmt",
        "yuva420p",
        "-auto-alt-ref",
        "0",
        "-deadline",
        "realtime",
        "-cpu-used",
        "7",
        "-row-mt",
        "1",
        "-crf",
        "20",
        "-b:v",
        "0",
        "-g",
        "30",
        file,
      ],
      o,
    );
    parts.push({ file, s: w.s, e: w.e });
  }
  return { rect, parts };
}

/** Join windows that nearly touch and put each edge on a frame. */
export function mergeWindows(ws: Window[], total: number, gap = 0.4): Window[] {
  const s = ws
      .filter((w) => w.e > w.s)
      .map((w) => ({ s: Math.max(0, w.s), e: Math.min(total, w.e) }))
      .sort((a, b) => a.s - b.s),
    out: Window[] = [];
  for (const w of s) {
    const p = out.at(-1);
    if (p && w.s - p.e < gap) p.e = Math.max(p.e, w.e);
    else out.push({ ...w });
  }
  return out.map((w) => ({ s: Math.floor(w.s * FPS + 1e-6) / FPS, e: Math.ceil(w.e * FPS - 1e-6) / FPS }));
}

/** Where to look: "head" keeps the head and shoulders, "person" the whole frame. */
export function cutRect(base: Base, kind: "head" | "person"): Rect {
  const f = base.faces.filter((r): r is Rect => !!r);
  if (kind === "person" || !f.length) return { x: 0, y: 0, w: base.w, h: base.h };
  const x0 = Math.min(...f.map((r) => r.x - r.w * 1.25)),
    x1 = Math.max(...f.map((r) => r.x + r.w * 2.25)),
    y1 = Math.max(...f.map((r) => r.y + r.h * 1.95));
  const x = Math.max(0, Math.floor(x0 / 2) * 2),
    w = even(Math.min(base.w, x1) - x),
    h = even(Math.min(base.h, y1));
  return { x, y: 0, w: Math.min(w, base.w - x), h };
}

/**
 * The room without the speaker, as one soft still. Where the person stood is filled from the wall around them, coarse
 * first and then finer, so no ghost of the face is left behind a cutout.
 */
export async function emptyRoom(
  base: Base,
  seconds: number,
  dir: string,
  o: RunOptions = {},
): Promise<{ file: string; w: number; h: number }> {
  const short = Math.min(base.w, base.h),
    z = Math.min(1, 512 / short),
    mw = by32(base.w * z),
    mh = by32(base.h * z),
    { s } = await open(),
    px = mw * mh,
    col = new Float32Array(px * 3),
    wt = new Float32Array(px),
    shots = 5;
  try {
    for await (const f of readFrames(
      base.file,
      mw,
      mh,
      `fps=${(shots / Math.max(1, seconds)).toFixed(5)},scale=${mw}:${mh}:flags=area`,
      { signal: o.signal },
    )) {
      const x = new Float32Array(3 * px);
      for (let i = 0; i < px; i++) for (let c = 0; c < 3; c++) x[c * px + i] = f[i * 3 + c]! / 127.5 - 1;
      const a = (await s.run({ input: new ort.Tensor("float32", x, [1, 3, mh, mw]) })).output!.data as Float32Array;
      // A little more than the person is left out: hair edges and shadows would tint the wall.
      const grow = new Float32Array(px),
        R = 7;
      for (let y = 0; y < mh; y++)
        for (let q = 0; q < mw; q++) {
          let m = 0;
          for (let d = -R; d <= R; d += R)
            for (let e = -R; e <= R; e += R) {
              const yy = Math.min(mh - 1, Math.max(0, y + d)),
                xx = Math.min(mw - 1, Math.max(0, q + e));
              m = Math.max(m, a[yy * mw + xx]!);
            }
          grow[y * mw + q] = m;
        }
      for (let i = 0; i < px; i++) {
        const w = Math.max(0, 1 - grow[i]! * 1.6) ** 2;
        wt[i]! += w;
        for (let c = 0; c < 3; c++) col[i * 3 + c]! += f[i * 3 + c]! * w;
      }
    }
  } finally {
    await s.release().catch(() => {});
  }
  type L = { w: number; h: number; c: Float32Array; a: Float32Array };
  const down = (l: L): L => {
    const w = Math.max(1, l.w >> 1),
      h = Math.max(1, l.h >> 1),
      c = new Float32Array(w * h * 3),
      a = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let q = 0; q < w; q++) {
        let t = 0;
        for (let d = 0; d < 2; d++)
          for (let e = 0; e < 2; e++) {
            const i = Math.min(l.h - 1, y * 2 + d) * l.w + Math.min(l.w - 1, q * 2 + e);
            t += l.a[i]!;
            for (let k = 0; k < 3; k++) c[(y * w + q) * 3 + k]! += l.c[i * 3 + k]!;
          }
        a[y * w + q] = t;
      }
    return { w, h, c, a };
  };
  const levels: L[] = [{ w: mw, h: mh, c: col, a: wt }];
  while (levels.at(-1)!.w > 4 && levels.at(-1)!.h > 4) levels.push(down(levels.at(-1)!));
  let up: { w: number; h: number; c: Float32Array } | null = null;
  for (const l of [...levels].reverse()) {
    const out = new Float32Array(l.w * l.h * 3);
    for (let y = 0; y < l.h; y++)
      for (let q = 0; q < l.w; q++) {
        const i = y * l.w + q,
          a = l.a[i]!,
          k = Math.min(1, a / 0.6);
        for (let c = 0; c < 3; c++) {
          let v = 0;
          if (up) {
            const fy = Math.min(up.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5)),
              fx = Math.min(up.w - 1, Math.max(0, (q + 0.5) / 2 - 0.5)),
              y0 = Math.floor(fy),
              x0 = Math.floor(fx),
              y1 = Math.min(up.h - 1, y0 + 1),
              x1 = Math.min(up.w - 1, x0 + 1),
              g = (yy: number, xx: number) => up!.c[(yy * up!.w + xx) * 3 + c]!;
            v =
              (g(y0, x0) * (1 - fx + x0) + g(y0, x1) * (fx - x0)) * (1 - fy + y0) +
              (g(y1, x0) * (1 - fx + x0) + g(y1, x1) * (fx - x0)) * (fy - y0);
          }
          out[i * 3 + c] = a > 1e-4 ? (l.c[i * 3 + c]! / a) * k + v * (1 - k) : v;
        }
      }
    up = { w: l.w, h: l.h, c: out };
  }
  const raw = Buffer.from(Uint8Array.from(up!.c, (v) => Math.max(0, Math.min(255, Math.round(v))))),
    file = join(dir, "room.jpg");
  await ffmpeg(
    [
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-s",
      `${mw}x${mh}`,
      "-i",
      "pipe:0",
      "-vf",
      `gblur=sigma=${(Math.min(mw, mh) * 0.014).toFixed(1)},scale=${even(base.w * 0.6)}:-2:flags=bicubic,noise=alls=3:allf=u`,
      "-frames:v",
      "1",
      "-update",
      "1",
      "-q:v",
      "3",
      file,
    ],
    {
      ...o,
      input: (async function* () {
        yield raw;
      })(),
    },
  );
  return { file, w: mw, h: mh };
}

export async function cutOut(
  base: Base,
  windows: Window[],
  kind: "head" | "person",
  dir: string,
  o: RunOptions & { onFrame?: (done: number, all: number) => void } = {},
): Promise<Cutout> {
  const rect = cutRect(base, kind),
    short = Math.min(base.w, base.h),
    z = Math.min(1, 512 / short),
    mw = by32(base.w * z),
    mh = by32(base.h * z),
    { s, ep } = await open();
  const all = windows.reduce((n, w) => n + Math.round((w.e - w.s) * FPS), 0);
  let done = 0;
  const parts: Cutout["parts"] = [];
  try {
    for (const [k, w] of windows.entries()) {
      const n = Math.round((w.e - w.s) * FPS),
        file = join(dir, `cut${k}.webm`),
        from = w.s;
      const mattes = async function* () {
        let prev: Float32Array | null = null,
          prevLuma: Float32Array | null = null;
        for await (const f of readFrames(
          base.file,
          mw,
          mh,
          `trim=start=${(from - 0.001).toFixed(4)}:end=${(w.e + 0.05).toFixed(4)},setpts=PTS-STARTPTS,scale=${mw}:${mh}:flags=area`,
          { signal: o.signal },
        )) {
          if (o.signal?.aborted) return;
          const px = mw * mh,
            x = new Float32Array(3 * px),
            luma = new Float32Array(px);
          for (let i = 0; i < px; i++) {
            const r = f[i * 3]!,
              g = f[i * 3 + 1]!,
              b = f[i * 3 + 2]!;
            x[i] = r / 127.5 - 1;
            x[px + i] = g / 127.5 - 1;
            x[2 * px + i] = b / 127.5 - 1;
            luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
          }
          const a = (await s.run({ input: new ort.Tensor("float32", x, [1, 3, mh, mw]) })).output!.data as Float32Array,
            out = Buffer.allocUnsafe(px),
            cur = new Float32Array(px);
          for (let i = 0; i < px; i++) {
            let v = Math.min(1, Math.max(0, (a[i]! - 0.06) / 0.88));
            // Where the picture did not change, the edge should not either: this takes the flicker out of hair.
            if (prev) {
              const still = Math.max(0, 1 - Math.abs(luma[i]! - prevLuma![i]!) / 14);
              v += (prev[i]! - v) * 0.55 * still;
            }
            cur[i] = v;
            out[i] = Math.round(v * 255);
          }
          prev = cur;
          prevLuma = luma;
          done++;
          o.onFrame?.(done, all);
          yield out;
        }
      };
      // Colour and matte are joined frame by frame. The matte edge is pulled in a touch so no old background shows.
      await ffmpeg(
        [
          "-f",
          "rawvideo",
          "-pix_fmt",
          "gray",
          "-s",
          `${mw}x${mh}`,
          "-r",
          String(FPS),
          "-i",
          "pipe:0",
          "-i",
          base.file,
          "-filter_complex",
          `[0:v]scale=${base.w}:${base.h}:flags=bicubic,erosion=threshold0=40,gblur=sigma=0.8,crop=${rect.w}:${rect.h}:${rect.x}:${rect.y},${CLOCK}[m];[1:v]trim=start=${(from - 0.001).toFixed(4)}:end=${(w.e + 0.05).toFixed(4)},crop=${rect.w}:${rect.h}:${rect.x}:${rect.y},format=yuv444p,${CLOCK}[c];[c][m]alphamerge,format=yuva420p[v]`,
          "-map",
          "[v]",
          "-frames:v",
          String(n),
          "-r",
          String(FPS),
          "-c:v",
          "libvpx-vp9",
          "-pix_fmt",
          "yuva420p",
          "-auto-alt-ref",
          "0",
          "-deadline",
          "realtime",
          "-cpu-used",
          "7",
          "-row-mt",
          "1",
          "-crf",
          "20",
          "-b:v",
          "0",
          "-g",
          "30",
          file,
        ],
        { ...o, input: mattes(), idle: 180 },
      );
      parts.push({ file, s: w.s, e: w.e });
    }
  } finally {
    await s.release().catch(() => {});
  }
  void ep;
  return { rect, parts };
}
