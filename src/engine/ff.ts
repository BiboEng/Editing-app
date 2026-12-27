// Every ffmpeg and ffprobe call goes through here.
//
// Uploads are untrusted: a "video" can really be a playlist that points at other files or web addresses. So input
// formats are on a short list and only local files may be opened.
import { spawn } from "node:child_process";

export const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
export const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

/** Container formats an upload may use (ffmpeg's demuxer names). */
export const INPUT_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,aac,flac,ogg,avi,mpegts,aiff";
/** Put these before every `-i` that opens something a person uploaded. */
export const SAFE_INPUT = ["-protocol_whitelist", "file", "-format_whitelist", INPUT_FORMATS];

export class FfError extends Error {
  constructor(
    message: string,
    readonly detail: string,
  ) {
    super(message);
    this.name = "FfError";
  }
}

export interface RunOptions {
  /** Seconds without any output before the process is stopped. */
  idle?: number;
  /** Seconds in total. */
  timeout?: number;
  signal?: AbortSignal;
  /** Length of the output in seconds, for `onProgress`. */
  duration?: number;
  onProgress?: (fraction: number) => void;
  cwd?: string;
}

function run(
  bin: string,
  args: string[],
  o: RunOptions & { capture?: boolean; onData?: (b: Buffer) => void; input?: AsyncIterable<Uint8Array> } = {},
) {
  return new Promise<{ out: Buffer; err: string }>((resolve, reject) => {
    const p = spawn(bin, args, {
      windowsHide: true,
      cwd: o.cwd,
      stdio: [o.input ? "pipe" : "ignore", "pipe", "pipe"],
      signal: o.signal,
    });
    const out: Buffer[] = [];
    let err = "";
    let done = false;
    let last = Date.now();
    const kill = (why: string) => {
      if (!done) {
        err += `\n${why}`;
        p.kill("SIGKILL");
      }
    };
    const watch = setInterval(() => {
      if (Date.now() - last > (o.idle ?? 120) * 1000) kill("stopped: no progress");
    }, 2000);
    const cap = o.timeout ? setTimeout(() => kill("stopped: took too long"), o.timeout * 1000) : null;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearInterval(watch);
      if (cap) clearTimeout(cap);
      fn();
    };
    p.stdout!.on("data", (b: Buffer) => {
      last = Date.now();
      if (o.onData) o.onData(b);
      else if (o.capture !== false) out.push(b);
    });
    p.stderr!.on("data", (b: Buffer) => {
      last = Date.now();
      const s = b.toString();
      err = (err + s).slice(-8000);
      if (o.onProgress && o.duration) {
        const m = [...s.matchAll(/out_time_us=(\d+)/g)].at(-1) ?? null;
        if (m) o.onProgress(Math.min(1, Number(m[1]) / 1e6 / o.duration));
      }
    });
    p.on("error", (e: NodeJS.ErrnoException) =>
      finish(() => reject(e.code === "ENOENT" ? new FfError(`${bin} is not installed`, "") : e)),
    );
    p.on("close", (code) =>
      finish(() =>
        code === 0
          ? resolve({ out: Buffer.concat(out), err })
          : reject(new FfError(`${bin.split(/[\\/]/).pop()} failed`, err.trim().split("\n").slice(-6).join("\n"))),
      ),
    );
    if (o.input && p.stdin) {
      const stdin = p.stdin;
      stdin.on("error", () => {});
      // Leaving the loop ends the source too, so whatever feeds it is stopped once ffmpeg has all it wants.
      const room = () =>
        new Promise<void>((ok) => {
          const go = () => {
            stdin.off("drain", go);
            stdin.off("close", go);
            ok();
          };
          stdin.once("drain", go);
          stdin.once("close", go);
          if (stdin.destroyed || done) go();
        });
      (async () => {
        for await (const chunk of o.input!) {
          last = Date.now();
          if (done || stdin.destroyed) return;
          if (!stdin.write(chunk)) await room();
          if (done || stdin.destroyed) return;
        }
        stdin.end();
      })().catch((e) => {
        kill(String(e));
      });
    }
  });
}

/** Run ffmpeg. `args` starts at the first input. Output files are overwritten. */
export const ffmpeg = (
  args: string[],
  o: RunOptions & { onData?: (b: Buffer) => void; input?: AsyncIterable<Uint8Array> } = {},
) =>
  run(
    FFMPEG,
    [
      "-hide_banner",
      "-nostdin",
      "-v",
      "error",
      ...(o.onProgress ? ["-progress", "pipe:2", "-nostats"] : []),
      "-y",
      ...args,
    ].filter((a) => !(o.input && a === "-nostdin")),
    o,
  );

export const ffprobeJson = async <T>(args: string[], o: RunOptions = {}): Promise<T> =>
  JSON.parse(
    (await run(FFPROBE, ["-v", "error", "-of", "json", ...args], { timeout: 40, ...o })).out.toString("utf8"),
  ) as T;

/** Sound as mono float samples. */
export async function readPcm(file: string, rate = 16000, o: RunOptions = {}): Promise<Float32Array> {
  const { out } = await run(
    FFMPEG,
    [
      "-hide_banner",
      "-nostdin",
      "-v",
      "error",
      ...SAFE_INPUT,
      "-i",
      file,
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "f32le",
      "-",
    ],
    o,
  );
  return new Float32Array(out.buffer, out.byteOffset, Math.floor(out.byteLength / 4)).slice();
}

/** Decoded frames, one after another, as RGB bytes. */
export async function* readFrames(
  file: string,
  w: number,
  h: number,
  vf: string,
  o: { pre?: string[]; signal?: AbortSignal } = {},
): AsyncGenerator<Buffer> {
  const p = spawn(
    FFMPEG,
    [
      "-hide_banner",
      "-nostdin",
      "-v",
      "error",
      ...(o.pre ?? []),
      ...SAFE_INPUT,
      "-i",
      file,
      "-an",
      "-vf",
      vf,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgb24",
      "-",
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"], signal: o.signal },
  );
  let err = "";
  p.stderr.on("data", (b) => {
    err = (err + b).slice(-2000);
  });
  const closed = new Promise<number | null>((r) => {
    p.on("close", r);
    p.on("error", () => r(-1));
  });
  const size = w * h * 3;
  let parts: Buffer[] = [];
  let have = 0;
  try {
    for await (const chunk of p.stdout as AsyncIterable<Buffer>) {
      parts.push(chunk);
      have += chunk.length;
      while (have >= size) {
        const all = Buffer.concat(parts);
        yield all.subarray(0, size);
        const rest = all.subarray(size);
        parts = rest.length ? [rest] : [];
        have = rest.length;
      }
    }
    if ((await closed) !== 0) throw new FfError("ffmpeg could not read the video", err.trim());
  } finally {
    if (p.exitCode === null) p.kill("SIGKILL");
  }
}
