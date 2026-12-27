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
