// ffmpeg is started hundreds of times for each video. Nothing may be left running afterwards.
import { describe, expect, it } from "vitest";
import { ffmpeg, readFrames } from "@/engine/ff";

const RAW = ["-f", "rawvideo", "-pix_fmt", "gray", "-s", "640x640", "-r", "30", "-i", "pipe:0"],
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
describe("feeding frames to ffmpeg", () => {
  it("stops the source when ffmpeg has enough", async () => {
    for (let k = 0; k < 6; k++) {
      let ended = false,
        sent = 0;
      const source = async function* () {
        try {
          for (;;) {
            sent++;
            yield Buffer.alloc(640 * 640, 90);
            if (sent % 7 === 0) await wait(1);
          }
        } finally {
          ended = true;
        }
      };
      await ffmpeg([...RAW, "-frames:v", String(2 + k), "-f", "null", "-"], { input: source() });
      for (let i = 0; i < 40 && !ended; i++) await wait(25);
      expect(ended).toBe(true);
      expect(sent).toBeLessThan(400);
    }
  });
  it("stops reading a video nobody wants the rest of", async () => {
    let n = 0;
    for await (const f of readFrames("tests/media/screen.mp4", 64, 36, "scale=64:36")) {
      expect(f.length).toBe(64 * 36 * 3);
      if (++n === 3) break;
    }
    expect(n).toBe(3);
  });
  it("says what went wrong", async () => {
    await expect(ffmpeg(["-i", "tests/media/nothing-here.mp4", "-f", "null", "-"])).rejects.toThrow(/ffmpeg/);
  });
  it("only opens plain media files", async () => {
    await expect(async () => {
      for await (const f of readFrames("http://127.0.0.1:9/x.mp4", 8, 8, "scale=8:8")) void f;
    }).rejects.toThrow();
  });
});
