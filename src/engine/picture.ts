// Cuts the footage for one film: the edited picture, a soft copy for backgrounds, extra clips and the speaker's cutout.
import { join } from "node:path";
import type { Box } from "./faces";
import { FFMPEG, ffmpeg, type RunOptions, SAFE_INPUT } from "./ff";
import type { Asset, Film, Shot } from "./film";
import { type Aspect, FPS, SIZES } from "./plan";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Layer {
  file: string;
  w: number;
  h: number;
}
/** The edited picture. `faces` and `boxes` are per shot, in pixels of this picture. */
export interface Base extends Layer {
  faces: (Rect | null)[];
  boxes: Rect[];
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
/** iPhone and camera HDR, brought down to normal colours. */
const TONEMAP =
  "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

/** How wide the picture is kept, compared to its height, so split layouts still have shoulders to show. */
const KEEP: Record<Aspect, number> = { "9:16": 1.2, "1:1": 1.45, "16:9": 9 };

/** The part of a source that is worth keeping for this shape: all of its height, and the width around the face. */
export function cropFor(a: Asset, face: Box | null, aspect: Aspect, keep = KEEP[aspect]): Rect {
  const w = Math.min(a.w, a.h * keep),
    cx = face ? (face.x + face.w / 2) * a.w : a.w / 2;
  return { x: Math.min(Math.max(0, cx - w / 2), a.w - w), y: 0, w, h: a.h };
}

/** Is the lower middle of the picture, where captions sit, so light that white words would be lost on it? Looks at one frame a second. */
export async function isLight(base: Base, o: RunOptions = {}): Promise<boolean> {
  let sum = 0,
    n = 0;
  await ffmpeg(
    [
      "-skip_frame",
      "nokey",
      "-i",
      base.file,
      "-vf",
      "crop=iw*0.72:ih*0.3:iw*0.14:ih*0.62,scale=1:1:flags=area,format=gray",
      "-fps_mode",
      "passthrough",
      "-f",
      "rawvideo",
      "-",
    ],
    {
      ...o,
      onData: (b) => {
        for (const v of b) {
          sum += v;
          n++;
        }
      },
    },
  );
  return n > 0 && sum / n > 150;
}

/** Silent footage as the background of a film that is told by a voice or by written lines. It plays on from scene to scene, and is softened where the scene shows a clip of its own. */
export async function cutBackdrop(
  film: Film,
  footage: Asset[],
  dir: string,
  o: RunOptions & { grade?: string | null; whole?: boolean } = {},
): Promise<Base> {
  const one = footage[0]!,
    W = o.whole ? even(Math.min(1920, one.w)) : SIZES[film.aspect].w,
    H = o.whole ? even((W * one.h) / one.w) : SIZES[film.aspect].h,
    file = join(dir, "base.mp4"),
    inputs: string[] = [],
    chains: string[] = [],
    at = new Map(footage.map((a) => [a.id, 0]));
  let k = 0,
    turn = 0;
  film.scenes.forEach((s, i) => {
    const own =
        (s.graphic as { type: string; asset?: string } | null)?.type === "clip"
          ? (s.graphic as { asset?: string }).asset
          : null,
      pool = own && footage.length > 1 ? footage.filter((a) => a.id !== own) : footage,
      a = pool[turn++ % pool.length]!;
    let left = Math.round((i === film.scenes.length - 1 ? film.seconds : s.e) * FPS) - Math.round(s.s * FPS);
    while (left > 0) {
      let from = at.get(a.id)!;
      if (from > a.seconds - 0.5) from = 0;
      const n = Math.max(1, Math.min(left, Math.floor((a.seconds - from) * FPS)));
      inputs.push(...SAFE_INPUT, "-ss", from.toFixed(4), "-t", (n / FPS + 0.25).toFixed(4), "-i", a.path);
      at.set(a.id, from + n / FPS);
      left -= n;
      chains.push(
        `[${k}:v]setpts=PTS-STARTPTS,fps=${FPS}:start_time=0,${o.whole ? `scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=bicubic,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2` : `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=bicubic,crop=${W}:${H}`},${a.hdr ? TONEMAP + "," : ""}${o.grade ? o.grade + "," : ""}${own && !o.whole ? "gblur=sigma=22," : ""}tpad=stop_mode=clone:stop=${n},trim=end_frame=${n},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${k}]`,
      );
      k++;
    }
  });
  chains.push(`${chains.map((_, i) => `[v${i}]`).join("")}concat=n=${k}:v=1:a=0[out]`);
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex",
      chains.join(";"),
      "-map",
      "[out]",
      "-r",
      String(FPS),
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "15",
      "-g",
      "30",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+faststart",
      file,
    ],
    { duration: film.seconds, ...o },
  );
  return {
    file,
    w: W,
    h: H,
    boxes: film.shots.map(() => ({ x: 0, y: 0, w: W, h: H })),
    faces: film.shots.map(() => null),
  };
}

export async function cutBase(
  film: Film,
  assets: Asset[],
  dir: string,
  o: RunOptions & { maxH?: number; grade?: string | null } = {},
): Promise<Base> {
  const by = new Map(assets.map((a) => [a.id, a])),
    pics = film.shots.map((s) => by.get(s.asset)!),
    video = film.shots.filter((_, k) => pics[k]!.kind === "video");
  const maxH = o.maxH ?? (film.aspect === "9:16" ? 1920 : film.aspect === "1:1" ? 1440 : 1260);
  // One crop per file, from the middle face of all its shots, so the frame does not hop about between cuts.
  const crops = new Map<string, Rect>();
  for (const a of assets)
    if (a.kind === "video") {
      const f = film.shots.filter((s) => s.asset === a.id && s.face).map((s) => s.face!);
      crops.set(a.id, f.length ? cropFor(a, mid(f), film.aspect) : { x: 0, y: 0, w: a.w, h: a.h });
    }
  const used = [...new Set(video.map((s) => s.asset))].map((id) => crops.get(id)!),
    ratios = used.map((r) => r.w / r.h),
    same = ratios.every((r) => Math.abs(r - ratios[0]!) < 0.04);
  const H = even(Math.min(maxH, Math.max(540, ...used.map((r) => r.h)))),
    W = even(same && used.length ? H * ratios[0]! : H * Math.max(1, ...ratios.filter((r) => r <= 1.8)));
  const boxes: Rect[] = [],
    faces: (Rect | null)[] = [];
  film.shots.forEach((s, k) => {
    const a = pics[k]!,
      c = crops.get(a.id);
    if (!c) {
      boxes.push({ x: 0, y: 0, w: W, h: H });
      faces.push(null);
      return;
    }
    const z = Math.min(W / c.w, H / c.h),
      w = even(c.w * z),
      h = even(c.h * z),
      b = { x: even((W - w) / 2) % W, y: even((H - h) / 2) % H, w, h };
    if (W - w < 4) b.x = 0;
    if (H - h < 4) b.y = 0;
    boxes.push(b);
    faces.push(
      s.face
        ? {
            x: b.x + (s.face.x * a.w - c.x) * z,
            y: b.y + (s.face.y * a.h - c.y) * z,
            w: s.face.w * a.w * z,
            h: s.face.h * a.h * z,
          }
        : null,
    );
  });
  const file = join(dir, "base.mp4"),
    inputs: string[] = [],
    chains: string[] = [];
  film.shots.forEach((s, k) => {
    const a = pics[k]!,
      n = Math.round((s.e - s.s) * FPS),
      b = boxes[k]!;
    if (a.kind !== "video") {
      inputs.push("-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:r=${FPS}:d=${(n / FPS).toFixed(4)}`);
      chains.push(`[${k}:v]format=yuv420p,setsar=1[v${k}]`);
      return;
    }
    const c = crops.get(a.id)!;
    inputs.push(
      ...SAFE_INPUT,
      "-ss",
      s.from.toFixed(4),
      "-t",
      ((n / FPS) * film.speed + 0.25).toFixed(4),
      "-i",
      a.path,
    );
    // Every shot is exactly n frames: short ones repeat their last frame, so sound and picture never drift apart.
    chains.push(
      `[${k}:v]setpts=(PTS-STARTPTS)/${film.speed},fps=${FPS}:start_time=0,crop=${even(c.w)}:${even(c.h)}:${Math.floor(c.x)}:${Math.floor(c.y)},scale=${b.w}:${b.h}:flags=bicubic,${a.hdr ? TONEMAP + "," : ""}${o.grade ? o.grade + "," : ""}pad=${W}:${H}:${b.x}:${b.y},tpad=stop_mode=clone:stop=${n},trim=end_frame=${n},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${k}]`,
    );
  });
  const extra = Math.max(0, film.frames - film.shots.reduce((t, s) => t + Math.round((s.e - s.s) * FPS), 0));
  chains.push(
    `${film.shots.map((_, k) => `[v${k}]`).join("")}concat=n=${film.shots.length}:v=1:a=0${extra ? `,tpad=stop_mode=clone:stop=${extra}` : ""}[out]`,
  );
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex",
      chains.join(";"),
      "-map",
      "[out]",
      "-r",
      String(FPS),
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "15",
      "-g",
      "30",
      "-color_range",
      "tv",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+faststart",
      file,
    ],
    { duration: film.seconds, ...o },
  );
  return { file, w: W, h: H, faces, boxes };
}

const mid = (b: Box[]): Box => {
  const m = (k: keyof Box) => [...b].map((v) => v[k]).sort((x, y) => x - y)[b.length >> 1]!;
  return { x: m("x"), y: m("y"), w: m("w"), h: m("h") };
};

/** A small blurred copy that fills the frame. Blurring it here once is far cheaper than blurring every frame in the browser. */
export async function softCopy(base: Base, film: Film, dir: string, o: RunOptions = {}): Promise<Layer> {
  const w = even(film.w / 4),
    h = even(film.h / 4),
    file = join(dir, "soft.mp4");
  await ffmpeg(
    [
      "-i",
      base.file,
      "-vf",
      `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=11,format=yuv420p`,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-g",
      "30",
      file,
    ],
    { duration: film.seconds, ...o },
  );
  return { file, w, h };
}

/** Part of another upload, cut to a window of the film. Loops if it is shorter than its window. */
export async function cutClip(
  a: Asset,
  from: number,
  seconds: number,
  box: { w: number; h: number },
  file: string,
  o: RunOptions = {},
): Promise<Layer> {
  const z = Math.min(1, Math.max(box.w / a.w, box.h / a.h)),
    w = even(a.w * z),
    h = even(a.h * z),
    start = Math.min(Math.max(0, from), Math.max(0, a.seconds - 0.5)),
    n = Math.ceil(seconds * FPS),
    room = a.seconds - start;
  await ffmpeg(
    [
      ...(room < seconds ? ["-stream_loop", "-1"] : []),
      ...SAFE_INPUT,
      "-ss",
      start.toFixed(3),
      "-t",
      (seconds + 0.2).toFixed(3),
      "-i",
      a.path,
      "-vf",
      `fps=${FPS},scale=${w}:${h},${a.hdr ? TONEMAP + "," : ""}tpad=stop_mode=clone:stop=${n},trim=end_frame=${n},setsar=1,format=yuv420p`,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "17",
      "-g",
      "30",
      file,
    ],
    o,
  );
  return { file, w, h };
}

/** One frame of the edited picture as a JPEG. */
export const still = (base: Base, t: number, file: string, vf = "null") =>
  ffmpeg(["-ss", t.toFixed(3), "-i", base.file, "-frames:v", "1", "-update", "1", "-q:v", "3", "-vf", vf, file], {
    timeout: 30,
  });

/** The middle face of the whole film, in pixels of the edited picture. */
export function mainFace(base: Base, shots: Shot[]): Rect | null {
  const f = base.faces
    .map((r, k) => ({ r, d: shots[k]!.e - shots[k]!.s }))
    .filter((v): v is { r: Rect; d: number } => !!v.r);
  if (!f.length) return null;
  const m = (k: keyof Rect) => {
    const s = f.map((v) => [v.r[k], v.d] as const).sort((a, b) => a[0] - b[0]),
      all = s.reduce((t, v) => t + v[1], 0);
    let n = 0;
    for (const [v, d] of s) {
      n += d;
      if (n >= all / 2) return v;
    }
    return s.at(-1)![0];
  };
  return { x: m("x"), y: m("y"), w: m("w"), h: m("h") };
}
void FFMPEG;
