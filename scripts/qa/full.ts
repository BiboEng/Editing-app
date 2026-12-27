// Render one real video per style and measure the finished file:  npx tsx scripts/qa/full.ts <id,id|all> [--clip file] [--aspect 9:16] [--again]
// Checks size, length, sound, loudness, and whether captions land on the words: the finished film is listened to again and
// each word's time is compared with the time it is shown. Results go to .tmp/full/report.json, frames to .tmp/full/<id>.jpg.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { draftSchema, repair, toPlan } from "../../src/ai/draft";
import { styleDoc } from "../../src/ai/planner";
import { type Analysis, analyse } from "../../src/engine/analyse";
import { FFMPEG, ffmpeg, ffprobeJson } from "../../src/engine/ff";
import { makeVideo } from "../../src/engine/make";
import { type Aspect, SIZES, type SpokenWord } from "../../src/engine/plan";
import { probe } from "../../src/engine/probe";
import { style, styles } from "../../src/engine/styles";
import { transcribe } from "../../src/engine/transcribe";
import { readStyle, rulePlan } from "../../tests/support/rules";

const args = process.argv.slice(2),
  opt = (k: string) => {
    const i = args.indexOf("--" + k);
    return i < 0 ? null : args[i + 1]!;
  },
  dir = resolve(".tmp/full");
mkdirSync(dir, { recursive: true });
const ids = args[0] === "all" ? [...styles().keys()] : args[0]!.split(","),
  file = join(dir, "report.json"),
  report: Record<string, object> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {},
  seen = new Map<string, Promise<Analysis>>();
const look = (f: string) =>
  seen.get(f) ??
  seen
    .set(f, (async () => analyse({ id: "A", name: basename(f), path: resolve(f) }, await probe(resolve(f)), {}))())
    .get(f)!;
const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""),
  q = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0;
const tag = opt("tag") ?? "";
for (const id of ids) {
  if (report[id + tag] && !args.includes("--again")) continue;
  const st = style(id),
    aspect = (opt("aspect") ?? st.aspect) as Aspect,
    clip =
      opt("clip") ??
      (st.inputs[0] === "audio" || st.inputs[0] === "screen" ? ".tmp/clips/voice17.m4a" : ".tmp/clips/talk17.mp4"),
    extra =
      id === "faceless-broll-reel"
        ? "data/samples/footage.mp4"
        : ["video-on-top-reaction", "youtube-broll-edit", "saas-product-demo"].includes(id)
          ? "data/samples/screen.mp4"
          : null,
    t0 = Date.now();
  try {
    const a = structuredClone(await look(clip)),
      b = extra ? structuredClone(await look(extra)) : null;
    if (b) {
      b.asset.id = "B";
    }
    const words: SpokenWord[] = a.words.map((w, i) => ({ i, asset: "A", text: w.text, s: w.s, e: w.e })),
      assets = [a.asset, ...(b ? [b.asset] : [])],
      ctx = {
        style: st,
        aspect,
        words,
        assets: assets.map((x) => ({ id: x.id, seconds: x.seconds, kind: x.kind })),
        said: words.map((w) => w.text).join(" "),
        script: null,
      };
    const plan = repair(
        toPlan(
          draftSchema.parse(
            rulePlan(
              words.map((w) => ({ i: w.i, t: w.text })),
              readStyle(styleDoc(st)),
              { seed: 0, clips: b ? [{ id: "B", seconds: b.asset.seconds }] : [] },
            ),
          ),
          ctx,
        ),
        ctx,
      ),
      work = join(dir, "work", id + tag),
      out = join(dir, `${id}${tag}.mp4`),
      r = await makeVideo({ plan, words, assets, aspect, work, out });
    const p = await ffprobeJson<{
        streams: { codec_type: string; codec_name: string; width?: number; height?: number; avg_frame_rate?: string }[];
        format: { duration: string; bit_rate: string };
      }>(["-show_streams", "-show_format", out]),
      v = p.streams.find((s) => s.codec_type === "video")!;
    const loud = String(
      spawnSync(
        FFMPEG,
        ["-hide_banner", "-nostats", "-i", out, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-"],
        { windowsHide: true },
      ).stderr,
    )
      .split("Summary:")
      .at(-1)!;
    const I = /I:\s+(-?[\d.]+) LUFS/.exec(loud)?.[1],
      peak = /Peak:\s+(-?[\d.]+) dBFS/.exec(loud)?.[1];
    const heard = (await transcribe(out, {})).words,
      off: number[] = [];
    let k = 0;
    for (const w of r.film.words) {
      for (let j = k; j < Math.min(heard.length, k + 6); j++)
        if (flat(heard[j]!.text) === flat(w.text) && Math.abs(heard[j]!.s - w.s) < 1.5) {
          off.push(Math.abs(heard[j]!.s - w.s));
          k = j + 1;
          break;
        }
    }
    const n = 6;
    await ffmpeg([
      "-i",
      out,
      "-vf",
      `fps=${(n / r.seconds).toFixed(4)}:start_time=${(r.seconds / n / 2).toFixed(3)},scale=${aspect === "16:9" ? 520 : 260}:-2,tile=${aspect === "16:9" ? 3 : 6}x${aspect === "16:9" ? 2 : 1}`,
      "-frames:v",
      "1",
      "-update",
      "1",
      "-q:v",
      "3",
      join(dir, `${id}${tag}.jpg`),
    ]);
    rmSync(work, { recursive: true, force: true });
    const size = SIZES[aspect],
      row = {
        ok:
          v.width === size.w &&
          v.height === size.h &&
          v.codec_name === "h264" &&
          Math.abs(Number(p.format.duration) - r.seconds) < 0.35,
        aspect,
        seconds: +r.seconds.toFixed(2),
        made: Math.round((Date.now() - t0) / 1000),
        fps: +((r.seconds * 30) / ((r.ms.draw ?? 1) / 1000)).toFixed(1),
        mbps: +(Number(p.format.bit_rate) / 1e6).toFixed(1),
        lufs: Number(I ?? 0),
        peak: Number(peak ?? 0),
        matched: `${off.length}/${r.film.words.length}`,
        syncMedianMs: Math.round(q(off, 0.5) * 1000),
        syncP90Ms: Math.round(q(off, 0.9) * 1000),
        notes: r.notes,
      };
    report[id + tag] = row;
    writeFileSync(file, JSON.stringify(report, null, 1));
    console.log(id + tag, JSON.stringify(row));
  } catch (e) {
    console.log(`XX ${id}: ${String((e as Error).message).slice(0, 400)}`);
  }
}
process.exit(0);
