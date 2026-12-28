// The sound of a film: voice cut to the shots, music under it, effects on what moves. Ends at -14 LUFS, peak under -1 dB.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ffmpeg, type RunOptions, SAFE_INPUT } from "./ff";
import type { Asset, Film } from "./film";
import { KIT } from "./paths";
import type { EditPlan } from "./plan";

const RATE = 48000;
/** Seconds from the start of each effect to its loudest moment, so that moment can sit on the action. */
export const SFX: Record<string, number> = {
  boom: 0.012,
  chime: 0.551,
  "ding-1": 0.062,
  "ding-2": 0.038,
  "impact-1": 0.027,
  "impact-2": 0.024,
  "marker-1": 0.062,
  "marker-2": 0.664,
  "pop-1": 0.02,
  "pop-2": 0.037,
  "pop-3": 0.061,
  "riser-1": 0.829,
  "riser-2": 0.831,
  rustle: 0.255,
  "scribble-1": 0.536,
  "scribble-2": 0.047,
  shutter: 0.246,
  "swish-1": 0.193,
  "swish-2": 0.068,
  thump: 0.015,
  "tick-1": 0.011,
  "tick-2": 0.011,
  "tick-3": 0.011,
  "whoosh-1": 0.379,
  "whoosh-2": 0.463,
  whoosh_soft: 0.324,
};
export interface SoundCue {
  t: number;
  name: string;
  v: number;
}

/** The voice (or the clip's own sound), cut exactly like the picture. */
export async function cutVoice(film: Film, assets: Asset[], dir: string, o: RunOptions = {}) {
  const by = new Map(assets.map((a) => [a.id, a])),
    inputs: string[] = [],
    chains: string[] = [],
    file = join(dir, "voice.wav");
  film.shots.forEach((s, k) => {
    const a = by.get(s.asset)!,
      d = s.e - s.s;
    if (!a.hasAudio) {
      inputs.push("-f", "lavfi", "-t", d.toFixed(4), "-i", `anullsrc=r=${RATE}:cl=mono`);
      chains.push(`[${k}:a]aformat=sample_fmts=fltp:channel_layouts=mono[a${k}]`);
      return;
    }
    inputs.push(...SAFE_INPUT, "-ss", s.from.toFixed(4), "-t", (d * film.speed + 0.06).toFixed(4), "-i", a.path);
    const n = Math.round(d * RATE);
    chains.push(
      `[${k}:a:0]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=mono${film.speed !== 1 ? `,atempo=${film.speed}` : ""},apad=whole_len=${n},atrim=end_sample=${n},asetpts=PTS-STARTPTS,afade=t=in:d=0.006,afade=t=out:st=${Math.max(0, d - 0.008).toFixed(4)}:d=0.008[a${k}]`,
    );
  });
  const total = Math.round(film.seconds * RATE);
  chains.push(
    `${film.shots.map((_, k) => `[a${k}]`).join("")}concat=n=${film.shots.length}:v=0:a=1,highpass=f=75,acompressor=threshold=-22dB:ratio=2.6:attack=8:release=140:makeup=1.6,apad=whole_len=${total},atrim=end_sample=${total}[out]`,
  );
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex",
      chains.join(";"),
      "-map",
      "[out]",
      "-ar",
      String(RATE),
      "-ac",
      "1",
      "-c:a",
      "pcm_f32le",
      file,
    ],
    o,
  );
  return file;
}

async function wav(name: string): Promise<Float32Array> {
  const b = await readFile(join(KIT, "sfx", `${name}.wav`));
  let p = 12,
    channels = 1,
    bits = 16,
    rate = RATE;
  while (p + 8 <= b.length) {
    const id = b.toString("ascii", p, p + 4),
      n = b.readUInt32LE(p + 4);
    if (id === "fmt ") {
      channels = b.readUInt16LE(p + 10);
      rate = b.readUInt32LE(p + 12);
      bits = b.readUInt16LE(p + 22);
    }
    if (id === "data") {
      const bytes = bits / 8,
        frames = Math.floor(Math.min(n, b.length - p - 8) / bytes / channels),
        step = rate / RATE,
        out = new Float32Array(Math.floor(frames / step));
      for (let i = 0; i < out.length; i++) {
        const f = Math.min(frames - 1, Math.floor(i * step));
        let v = 0;
        for (let c = 0; c < channels; c++) {
          const q = p + 8 + (f * channels + c) * bytes;
          v += bits === 16 ? b.readInt16LE(q) / 32768 : bits === 24 ? b.readIntLE(q, 3) / 8388608 : b.readFloatLE(q);
        }
        out[i] = v / channels;
      }
      return out;
    }
    p += 8 + n + (n & 1);
  }
  throw new Error(`${name}.wav has no sound in it`);
}

async function effects(cues: SoundCue[], seconds: number, level: number, dir: string) {
  const mix = new Float32Array(Math.ceil(seconds * RATE)),
    cache = new Map<string, Float32Array>();
  let last = -1;
  for (const c of [...cues].sort((a, b) => a.t - b.t)) {
    if (!(c.name in SFX) || c.t < 0 || c.t > seconds) continue;
    // Two effects in the same instant are one smeared noise. Keep the first.
    if (c.t - last < 0.045) continue;
    last = c.t;
    let s = cache.get(c.name);
    if (!s) cache.set(c.name, (s = await wav(c.name)));
    const at = Math.round((c.t - SFX[c.name]!) * RATE),
      g = c.v * level;
    for (let i = Math.max(0, -at); i < s.length && at + i < mix.length; i++) mix[at + i]! += s[i]! * g;
  }
  const head = Buffer.alloc(44),
    n = mix.length * 4;
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + n, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(32, 34);
  head.write("data", 36);
  head.writeUInt32LE(n, 40);
  const file = join(dir, "sfx.wav");
  await writeFile(file, Buffer.concat([head, Buffer.from(mix.buffer)]));
  return file;
}

interface Loud {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}
async function measure(args: string[], graph: string, o: RunOptions): Promise<Loud> {
  // loudnorm prints its numbers at info level.
  const { spawn } = await import("node:child_process");
  const { FFMPEG } = await import("./ff");
  return new Promise((ok, no) => {
    let e = "";
    const p = spawn(
      FFMPEG,
      ["-hide_banner", "-nostdin", ...args, "-filter_complex", graph, "-map", "[out]", "-f", "null", "-"],
      { windowsHide: true, signal: o.signal, stdio: ["ignore", "ignore", "pipe"] },
    );
    p.stderr.on("data", (b) => {
      e = (e + b).slice(-6000);
    });
    p.on("error", no);
    p.on("close", () => {
      const m = /\{[^{}]*"input_i"[^{}]*\}/.exec(e);
      if (m) ok(JSON.parse(m[0]) as Loud);
      else no(new Error("Could not measure the sound: " + e.slice(-300)));
    });
  });
}

/** Loudness of the beds as they ship (LUFS), so music lands at the same level whichever one is picked. */
const BED_LUFS: Record<string, number> = { upbeat: -17.5, calm: -16.7, steady: -17.3, "warm-pulse": -16.8 };

/** How much closer to the voice somebody's own song sits than a built-in bed. They picked it, so it should be heard. */
const OWN_CLOSER = 4;
/** The part of an uploaded song that will play, level and long enough for the film. It repeats when it is shorter. */
async function ownMusic(file: string, seconds: number, dir: string, o: RunOptions) {
  const graph = `[0:a:0]aresample=${RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${seconds.toFixed(3)},asetpts=PTS-STARTPTS`,
    args = ["-stream_loop", "-1", ...SAFE_INPUT, "-vn", "-i", file],
    m = await measure(args, `${graph},loudnorm=I=-17:TP=-2:LRA=20:print_format=json[out]`, o),
    loud = Number(m.input_i);
  if (!Number.isFinite(loud) || loud < -60) throw new Error("The music file has no sound in it.");
  const out = join(dir, "own-music.wav");
  await ffmpeg(
    [
      ...args,
      "-filter_complex",
      `${graph},volume=${Math.min(30, -17 - loud).toFixed(2)}dB,alimiter=limit=0.9:level=false[out]`,
      "-map",
      "[out]",
      "-c:a",
      "pcm_s16le",
      out,
    ],
    o,
  );
  return out;
}

export async function mixSound(
  film: Film,
  plan: EditPlan,
  voice: string,
  cues: SoundCue[],
  dir: string,
  o: RunOptions & { musicUnder?: number; own?: string | null } = {},
) {
  const D = film.seconds,
    fx = await effects(plan.sounds.on ? cues : [], D, plan.sounds.level, dir),
    own = o.own ? await ownMusic(o.own, D, dir, o) : null,
    bed = own ? "own" : plan.music.bed,
    silent = film.shots.every((s) => s.asset === "script");
  const under = silent ? -17 : -14 - (o.musicUnder ?? 17) + (own ? OWN_CLOSER : 0),
    gain =
      bed === "none" ? 0 : under - (own ? -17 : BED_LUFS[bed]!) + 20 * Math.log10(Math.max(0.05, plan.music.level));
  const args = [
    "-i",
    voice,
    "-i",
    fx,
    ...(own ? ["-i", own] : bed === "none" ? [] : ["-stream_loop", "-1", "-i", join(KIT, "music", `bed-${bed}.m4a`)]),
  ];
  // The voice is brought to one level first, so the music and effects always sit the same distance under it.
  const v = silent
    ? null
    : await measure(["-i", voice], "[0:a]loudnorm=I=-15:TP=-2:LRA=11:print_format=json[out]", o).catch(() => null);
  const vg = v && Number.isFinite(Number(v.input_i)) ? Math.max(-12, Math.min(26, -15 - Number(v.input_i))) : 0;
  const graph = [
    `[0:a]volume=${vg.toFixed(2)}dB,alimiter=limit=0.8:level=false,asplit=2[v][key]`,
    `[1:a]volume=0dB[fx]`,
    ...(bed === "none"
      ? ["[key]anullsink"]
      : [
          `[2:a]aresample=${RATE},aformat=channel_layouts=stereo,atrim=0:${D.toFixed(3)},volume=${gain.toFixed(2)}dB,afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, D - 1.3).toFixed(3)}:d=1.3[m0]`,
          `[m0][key]sidechaincompress=threshold=0.05:ratio=2.2:attack=20:release=380[m]`,
        ]),
    `[v][fx]${bed === "none" ? "" : "[m]"}amix=inputs=${bed === "none" ? 2 : 3}:duration=first:normalize=0,aformat=channel_layouts=stereo`,
  ];
  const body = graph.join(";"),
    m = await measure(args, `${body},loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json[out]`, o),
    file = join(dir, "sound.m4a"),
    ok = Number.isFinite(Number(m.input_i)) && Number(m.input_i) > -60;
  const norm = ok
    ? `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
    : "anull";
  await ffmpeg(
    [
      ...args,
      "-filter_complex",
      `${body},${norm},aresample=${RATE},alimiter=limit=0.88:level=false,atrim=0:${D.toFixed(4)}[out]`,
      "-map",
      "[out]",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ac",
      "2",
      file,
    ],
    o,
  );
  return file;
}
