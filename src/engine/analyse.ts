// What is in an upload: the words, the pauses, the faces, and what kind of clip it is. All of it runs on this machine.
import { faceShare, findFaces } from "./faces";
import type { Asset } from "./film";
import type { RunOptions } from "./ff";
import { hairAbove } from "./matte";
import type { MediaInfo } from "./probe";
import { activity, quietRuns } from "./sound";
import { type TimedWord, transcribe } from "./transcribe";

export interface Analysis {
  asset: Asset;
  words: TimedWord[];
  faceShare: number;
  people: number;
  speech: boolean;
  confidence: number;
}

export async function analyse(
  file: { id: string; name: string; path: string },
  info: MediaInfo,
  o: RunOptions = {},
): Promise<Analysis> {
  const [t, faces] = await Promise.all([
    info.hasAudio ? transcribe(file.path, { signal: o.signal }) : null,
    info.kind === "video" ? findFaces(file.path, { w: info.w, h: info.h }, { fps: 3, signal: o.signal }) : [],
  ]);
  // A few stray words over music or noise are not speech.
  const words = t && t.confidence > 0.55 && t.words.length >= 3 && t.words.length / t.seconds > 0.25 ? t.words : [],
    share = faceShare(faces);
  const role: Asset["role"] =
      info.kind === "audio" ? "voice" : share > 0.35 && words.length ? "talk" : words.length ? "screen" : "broll",
    hair = role === "talk" ? await hairAbove(file.path, info, faces, { signal: o.signal }).catch(() => null) : null;
  return {
    asset: {
      id: file.id,
      name: file.name,
      path: file.path,
      kind: info.kind,
      w: info.w,
      h: info.h,
      fps: info.fps,
      seconds: info.seconds,
      hasAudio: info.hasAudio,
      hdr: info.hdr,
      role,
      faces,
      quiet: t ? quietRuns(t.envelope, 0.14) : [],
      hair,
    },
    words,
    faceShare: share,
    people: Math.max(0, ...faces.map((f) => f.count)),
    speech: words.length > 0,
    confidence: t?.confidence ?? 0,
  };
}
void activity;
