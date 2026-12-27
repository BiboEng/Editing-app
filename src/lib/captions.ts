// The words of a finished video as a captions file (.srt), timed to the finished cut. YouTube and most players take it.
import { type FilmWord, makeFilm } from "@/engine/film";
import type { Aspect, EditPlan } from "@/engine/plan";
import { rulesOf, style } from "@/engine/styles";
import { db } from "./db";
import { planContext } from "./flow";

const stamp = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000)),
    pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};
/** Two rows of about the same length once a line gets long. */
const rows = (text: string) => {
  if (text.length <= 42) return text;
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index),
    cut = spaces.reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a), spaces[0]!);
  return `${text.slice(0, cut)}\n${text.slice(cut + 1)}`;
};

export function srt(words: Pick<FilmWord, "text" | "s" | "e">[], seconds: number): string {
  const lines: (typeof words)[] = [];
  let now: typeof words = [];
  for (const w of words) {
    const last = now.at(-1),
      text = now.map((x) => x.text).join(" ");
    if (
      last &&
      ((/[.?!]$/.test(last.text) && text.length > 12) ||
        w.s - last.e > 0.7 ||
        text.length + w.text.length > 76 ||
        w.e - now[0]!.s > 6)
    ) {
      lines.push(now);
      now = [];
    }
    now.push(w);
  }
  if (now.length) lines.push(now);
  return lines
    .map((l, i) => {
      const end = Math.min(l.at(-1)!.e + 0.5, lines[i + 1] ? lines[i + 1]![0]!.s - 0.02 : seconds);
      return `${i + 1}\n${stamp(l[0]!.s)} --> ${stamp(Math.max(end, l[0]!.s + 0.2))}\n${rows(l.map((w) => w.text).join(" "))}\n`;
    })
    .join("\n");
}

/** Captions for one finished shape of a version, worked out again from its plan. */
export async function captionsFor(renderId: string): Promise<string | null> {
  const r = await db.render.findUnique({ where: { id: renderId }, include: { version: { include: { video: true } } } });
  if (!r?.version.plan) return null;
  const plan = JSON.parse(r.version.plan) as EditPlan,
    c = await planContext(r.version.video, plan, plan.style),
    film = makeFilm(plan, {
      words: c.words,
      assets: c.assets,
      rules: rulesOf(style(plan.style)),
      aspect: r.shape as Aspect,
    });
  return srt(film.words, film.seconds);
}
