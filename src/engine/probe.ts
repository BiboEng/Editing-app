// What a file really is. The name and type the browser sends are never trusted.
import { FFMPEG, FfError, ffmpeg, ffprobeJson, SAFE_INPUT } from "./ff";

export interface MediaInfo {
  kind: "video" | "audio";
  seconds: number;
  w: number;
  h: number;
  fps: number;
  hasAudio: boolean;
  hdr: boolean;
  codec: string;
  format: string;
}

export type RejectCode = "too_long" | "too_short" | "unsupported" | "broken" | "no_sound" | "too_big";
export class MediaRejected extends Error {
  constructor(
    readonly code: RejectCode,
    message: string,
  ) {
    super(message);
    this.name = "MediaRejected";
  }
}

interface Probe {
  format?: { duration?: string; format_name?: string };
  streams?: {
    codec_type: string;
    codec_name?: string;
    width?: number;
    height?: number;
    avg_frame_rate?: string;
    r_frame_rate?: string;
    duration?: string;
    color_transfer?: string;
    sample_aspect_ratio?: string;
    disposition?: { attached_pic?: number };
    side_data_list?: { rotation?: number }[];
    tags?: { rotate?: string };
  }[];
}

const rate = (r?: string) => {
  const [a, b] = (r ?? "0/1").split("/").map(Number);
  return b ? a! / b : 0;
};
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export async function probe(file: string, maxSeconds = 120): Promise<MediaInfo> {
  let p: Probe;
  try {
    p = await ffprobeJson<Probe>([...SAFE_INPUT, "-show_format", "-show_streams", file]);
  } catch (e) {
    if (e instanceof FfError && /not installed/.test(e.message)) throw e;
    throw new MediaRejected(
      "unsupported",
      "This file isn't a video or audio format we can open. Try MP4, MOV, WebM, MP3, WAV or M4A.",
    );
  }
  const video = p.streams?.find(
      (s) => s.codec_type === "video" && !s.disposition?.attached_pic && (s.width ?? 0) >= 16,
    ),
    audio = p.streams?.find((s) => s.codec_type === "audio");
  if (!video && !audio) throw new MediaRejected("unsupported", "There is no picture or sound in this file.");
  let seconds = Math.max(Number(p.format?.duration) || 0, 0) || Number(video?.duration ?? audio?.duration) || 0;
  if (!seconds) seconds = await countSeconds(file); // browser recordings often leave the length out
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new MediaRejected("broken", "This file looks damaged, so we can't read it.");
  // A few frames over the limit is a rounding matter, not a longer video.
  if (seconds > maxSeconds + 0.75)
    throw new MediaRejected(
      "too_long",
      `This file is ${clock(seconds)} long. Files can be up to ${clock(maxSeconds)}, so please trim it and try again.`,
    );
  if (seconds < 1) throw new MediaRejected("too_short", "This file is less than a second long.");
  const turn =
    Math.abs(
      Math.round(
        (video?.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? Number(video?.tags?.rotate ?? 0)) /
          90,
      ),
    ) %
      2 ===
    1;
  const [sn, sd] = (video?.sample_aspect_ratio ?? "1:1").split(":").map(Number),
    sar = sn && sd ? sn / sd : 1;
  const w0 = Math.round((video?.width ?? 0) * sar),
    h0 = video?.height ?? 0;
  if (video && Math.max(w0, h0) > 8192)
    throw new MediaRejected("too_big", "This picture is larger than 8K. Please export it at 4K or smaller.");
  return {
    kind: video ? "video" : "audio",
    seconds,
    w: turn ? h0 : w0,
    h: turn ? w0 : h0,
    fps: video ? Math.min(240, rate(video.avg_frame_rate) || rate(video.r_frame_rate) || 30) : 0,
    hasAudio: !!audio,
    hdr: /smpte2084|arib-std-b67/.test(video?.color_transfer ?? ""),
    codec: (video ?? audio)!.codec_name ?? "",
    format: p.format?.format_name ?? "",
  };
}

async function countSeconds(file: string) {
  let last = 0;
  await ffmpeg([...SAFE_INPUT, "-i", file, "-map", "0", "-c", "copy", "-f", "null", "-"], {
    timeout: 60,
    duration: 1e6,
    onProgress: (f) => {
      last = f * 1e6;
    },
  }).catch(() => {});
  return last;
}
void FFMPEG;
