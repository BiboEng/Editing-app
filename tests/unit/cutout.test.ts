// The cutout has to follow the person. Once, it silently kept the mask of the first frame, which a still speaker hides.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ffmpeg } from "@/engine/ff";
import { cutGiven, cutOut } from "@/engine/matte";
import type { Base } from "@/engine/picture";

const DIR = ".tmp/unit/cut",
  W = 180,
  H = 240,
  MODEL = join(process.env.MODELS_DIR ?? "data/models", "modnet/model.onnx");
const alpha = async (file: string) => {
  const parts: Buffer[] = [];
  await ffmpeg(
    [
      "-c:v",
      "libvpx-vp9",
      "-i",
      file,
      "-vf",
      `alphaextract,scale=${W}:${H}`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "-",
    ],
    { onData: (b) => parts.push(b) },
  );
  return Buffer.concat(parts);
};
/** Pixels that are person in one frame and not in the other. */
const moved = (a: Buffer, i: number, j: number) => {
  let n = 0;
  for (let k = 0; k < W * H; k++) if (Math.abs(a[i * W * H + k]! - a[j * W * H + k]!) > 110) n++;
  return n;
};
const base = async (name: string, args: string[]): Promise<Base> => {
  mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/${name}.mp4`;
  await ffmpeg([...args, "-r", "30", "-an", "-c:v", "libx264", "-crf", "15", "-g", "30", "-pix_fmt", "yuv420p", file]);
  return { file, w: 720, h: 960, boxes: [], faces: [] };
};

describe("cutting the person out", () => {
  it("moves a given mask with the picture", async () => {
    const box = (c: string) => [
        "-f",
        "lavfi",
        "-i",
        `color=${c}:s=720x960:r=30:d=2`,
        "-f",
        "lavfi",
        "-i",
        "color=white:s=200x500:r=30:d=2",
        "-filter_complex",
        "[0][1]overlay=x='60+t*200':y=300",
      ],
      b = await base("p", box("gray")),
      m = await base("m", box("black"));
    const c = await cutGiven(b, m, [{ s: 0.5, e: 1.5 }], "person", DIR),
      a = await alpha(c.parts[0]!.file);
    expect(a.length / (W * H)).toBe(30);
    const left = (i: number) => {
      for (let x = 0; x < W; x++) if (a[i * W * H + 120 * W + x]! > 128) return x;
      return -1;
    };
    for (const i of [0, 10, 29])
      expect(Math.abs(left(i) - (60 + (0.5 + i / 30) * 200) / 4), `frame ${i}`).toBeLessThan(2.5);
  });
  it.skipIf(!existsSync(MODEL))(
    "keeps up with a person who moves",
    async () => {
      const b = await base("t", ["-t", "2", "-i", "tests/media/talk.mp4"]),
        c = await cutOut(b, [{ s: 0, e: 2 }], "person", DIR),
        a = await alpha(c.parts[0]!.file);
      expect(a.length / (W * H)).toBe(60);
      const from0 = [12, 24, 36, 48].map((i) => moved(a, i, 0)),
        step = [12, 24, 36, 48].map((i) => moved(a, i, i + 1));
      expect(Math.max(...from0)).toBeGreaterThan(150);
      expect(Math.max(...step)).toBeLessThan(Math.max(...from0));
    },
    60_000,
  );
});
