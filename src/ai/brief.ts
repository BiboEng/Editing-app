// The conversation's memory: what is known, what is still worth asking, and what was seen in the files.
import { z } from "zod";

export const TOPICS = ["combine", "platform", "goal", "cut", "add", "keep"] as const;
export type Topic = (typeof TOPICS)[number];
/** Questions in total, with joining files and picking a style counted in. */
export const MAX_QUESTIONS = 5;
export const YOU_DECIDE = "You decide";

export interface FileNote {
  id: string;
  name: string;
  kind: "video" | "audio";
  seconds: number;
  shape: string;
  role: string;
  words: number;
  said: string;
  summary: string | null;
  hasAudio?: boolean;
}
export interface Question {
  topic: Topic;
  text: string;
  options: string[];
}
export interface Answer {
  topic: Topic | "style";
  question: string;
  answer: string;
}
export interface Brief {
  description: string;
  known: Partial<Record<Topic, string>>;
  answers: Answer[];
  queue: Question[];
  suggestions: { id: string; reason: string }[];
  asked: number;
  /** The uploaded file that plays as background music. It is heard, never shown, and costs nothing. */
  music?: string | null;
  /** Files added after a video was made: what was known before, and the video they may belong to. */
  before?: Brief;
  videoId?: string | null;
}
export const emptyBrief = (): Brief => ({
  description: "",
  known: {},
  answers: [],
  queue: [],
  suggestions: [],
  asked: 0,
});

export const knownText = (b: Brief) =>
  [
    b.description && `What they wrote: ${b.description}`,
    ...Object.entries(b.known)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`),
    ...b.answers.map((a) => `Asked "${a.question}" they said "${a.answer}"`),
  ]
    .filter(Boolean)
    .join("\n") || "They wrote nothing about it.";

export const filesText = (f: FileNote[]) =>
  f
    .map(
      (x, i) =>
        `File ${i + 1} (${x.kind}, ${Math.round(x.seconds)}s, ${x.shape}, ${x.role}): ${x.name}\n${x.summary ? `Shows: ${x.summary}\n` : ""}${x.words ? `Says: ${x.said}` : "Nobody speaks in it."}`,
    )
    .join("\n\n");

const LENGTH = /(\d+(?:\.\d+)?)\s*-?\s*(s|secs?|seconds?|m|mins?|minutes?)\b/i;
/** A length written in words, in seconds. */
export const lengthIn = (s: string): number | null => {
  const m = LENGTH.exec(s);
  return m ? Number(m[1]) * (/^m/i.test(m[2]!) ? 60 : 1) : null;
};
/** How long the person wants the video to be. `most` means anything shorter is fine too. */
export function lengthWanted(b: Brief): { seconds: number; most: boolean } | null {
  const said = [
    ...b.answers.filter((a) => a.topic === "cut").map((a) => a.answer),
    b.known.cut ?? "",
    /\b(make|keep|cut|trim|shorten|around|about|under|long|into)\b/i.test(b.description) ? b.description : "",
  ];
  for (const s of said) {
    const seconds = lengthIn(s);
    if (seconds && seconds >= 3)
      return {
        seconds,
        most: /\b(under|less than|below|up to|at most|max(imum)?|no more than|shorter than)\b/i.test(s),
      };
  }
  return null;
}

const short = (n: number) => z.string().trim().min(1).max(n);
export const understandSchema = z.object({
  title: short(80),
  notice: short(280),
  known: z.object({
    platform: z.string().nullish(),
    goal: z.string().nullish(),
    cut: z.string().nullish(),
    add: z.string().nullish(),
    keep: z.string().nullish(),
    combine: z.enum(["one", "separate"]).nullish(),
  }),
  /** The number of the file they want as background music. */
  music: z.coerce.number().int().nullish().catch(null),
  questions: z
    .array(
      z.object({
        topic: z.enum(["platform", "goal", "cut", "add", "keep"]),
        text: short(140),
        options: z.array(short(40)).min(2).max(5),
      }),
    )
    .max(4),
});
