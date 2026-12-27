// Where the face is, a few times a second. YuNet (MIT).
import { readFrames } from "./ff";
import { ort, session } from "./onnx";

/** A face box as fractions of the frame. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface FaceAt {
  t: number;
  box: Box | null;
  score: number;
  count: number;
}

const N = 640;

function detect(out: Record<string, ort.Tensor>, min = 0.6) {
  const found: { x: number; y: number; w: number; h: number; s: number }[] = [];
  for (const stride of [8, 16, 32]) {
    const n = N / stride,
      cls = out[`cls_${stride}`]!.data as Float32Array,
      obj = out[`obj_${stride}`]!.data as Float32Array,
      bb = out[`bbox_${stride}`]!.data as Float32Array;
    for (let i = 0; i < n * n; i++) {
      const s = Math.sqrt(Math.max(0, cls[i]!) * Math.max(0, obj[i]!));
      if (s < min) continue;
      const col = i % n,
        row = (i / n) | 0,
        w = Math.exp(bb[i * 4 + 2]!) * stride,
        h = Math.exp(bb[i * 4 + 3]!) * stride;
      found.push({ x: (col + bb[i * 4]!) * stride - w / 2, y: (row + bb[i * 4 + 1]!) * stride - h / 2, w, h, s });
    }
  }
  found.sort((a, b) => b.s - a.s);
  const keep: typeof found = [];
  for (const f of found) {
    if (
      keep.every((k) => {
        const ix = Math.max(0, Math.min(f.x + f.w, k.x + k.w) - Math.max(f.x, k.x)),
          iy = Math.max(0, Math.min(f.y + f.h, k.y + k.h) - Math.max(f.y, k.y)),
          i = ix * iy;
        return i / (f.w * f.h + k.w * k.h - i) < 0.3;
      })
    )
      keep.push(f);
  }
  return keep;
}

type Found = ReturnType<typeof detect>[number];

/** Sure and large beats large: a round thing on the wall can look a little like a face. */
const rank = (f: Found) => (f.s - 0.45) ** 2 * Math.sqrt(f.w * f.h);

export async function findFaces(
  file: string,
  size: { w: number; h: number },
  o: { fps?: number; signal?: AbortSignal; onFrame?: (t: number) => void } = {},
): Promise<FaceAt[]> {
  const fps = o.fps ?? 3,
    scale = Math.min(N / size.w, N / size.h),
    w = Math.round(size.w * scale),
    h = Math.round(size.h * scale),
    s = await session("yunet/face.onnx", { threads: 2 }),
    seen: Found[][] = [];
  for await (const f of readFrames(file, N, N, `fps=${fps},scale=${w}:${h},pad=${N}:${N}:0:0`, { signal: o.signal })) {
    const x = new Float32Array(3 * N * N); // the model reads blue, green, red
    for (let i = 0; i < N * N; i++) {
      x[i] = f[i * 3 + 2]!;
      x[N * N + i] = f[i * 3 + 1]!;
      x[2 * N * N + i] = f[i * 3]!;
    }
    seen.push(
      detect((await s.run({ input: new ort.Tensor("float32", x, [1, 3, N, N]) })) as Record<string, ort.Tensor>, 0.65),
    );
    o.onFrame?.(seen.length / fps);
  }
  // Follow one face: start from the best sighting anywhere and prefer the nearest match either side of it.
  const out: FaceAt[] = seen.map((_, k) => ({ t: k / fps, box: null, score: 0, count: 0 }));
  let start = -1,
    best = 0;
  seen.forEach((fs, k) => {
    for (const f of fs)
      if (rank(f) > best) {
        best = rank(f);
        start = k;
      }
  });
  const follow = (from: number, step: number) => {
    let last: Found | null = null,
      lost = 0;
    for (let k = from; k >= 0 && k < seen.length; k += step) {
      const near = (f: Found) =>
        last
          ? Math.exp(
              -Math.hypot(f.x + f.w / 2 - last.x - last.w / 2, f.y + f.h / 2 - last.y - last.h / 2) /
                (last.w * (1.2 + lost * 0.5)),
            )
          : 1;
      const main = [...seen[k]!].sort((a, b) => rank(b) * near(b) - rank(a) * near(a))[0];
      if (!main || (last && near(main) < 0.12 && main.s < 0.85)) {
        lost++;
        continue;
      }
      last = main;
      lost = 0;
      out[k] = {
        t: k / fps,
        score: main.s,
        count: seen[k]!.filter((b) => b.s > 0.8 && b.w * b.h > main.w * main.h * 0.35).length,
        box: { x: main.x / w, y: main.y / h, w: main.w / w, h: main.h / h },
      };
    }
  };
  if (start >= 0) {
    follow(start, 1);
    follow(start, -1);
  }
  return out;
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1]!;
};

/** One steady box for a stretch of time: the middle position, so a nod does not move the frame. */
export function steadyFace(track: FaceAt[], from = 0, to = Infinity): Box | null {
  const b = track.filter((f) => f.box && f.t >= from - 0.35 && f.t <= to + 0.35).map((f) => f.box!);
  if (!b.length) return null;
  return {
    x: median(b.map((v) => v.x)),
    y: median(b.map((v) => v.y)),
    w: median(b.map((v) => v.w)),
    h: median(b.map((v) => v.h)),
  };
}

/** How much of the clip shows a face. */
export const faceShare = (track: FaceAt[]) => (track.length ? track.filter((f) => f.box).length / track.length : 0);
