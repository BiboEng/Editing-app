// Look at many styles at once:  npx tsx scripts/qa/styles.ts <id,id|all> [--shapes 9:16,1:1,16:9] [--clip file] [--n 6] [--full]
// Plans come from the test rules, so every style is exercised with the same words and no key is needed.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { draftSchema, repair, toPlan, planProblems } from "../../src/ai/draft";
import { styleDoc } from "../../src/ai/planner";
import { type Analysis, analyse } from "../../src/engine/analyse";
import { makeVideo } from "../../src/engine/make";
import { type Aspect, scriptWords, type SpokenWord } from "../../src/engine/plan";
import { probe } from "../../src/engine/probe";
import { sheet, stills, stillTimes } from "../../src/engine/stills";
import { style, styles } from "../../src/engine/styles";
import { readStyle, rulePlan } from "../../tests/support/rules";

const args = process.argv.slice(2),
  opt = (k: string) => {
    const i = args.indexOf("--" + k);
    return i < 0 ? null : (args[i + 1] ?? "");
  },
  full = args.includes("--full");
const ids = args[0] === "all" ? [...styles().keys()] : args[0]!.split(","),
  shapes = (opt("shapes")?.split(",") ?? ["9:16"]) as Aspect[],
  n = Number(opt("n") ?? 6);
const cached = async (c: string, k: number): Promise<Analysis> => {
  mkdirSync(".tmp/cache", { recursive: true });
  const f = `.tmp/cache/${basename(c)}.${createHash("md5")
    .update(resolve(c) + statSync(c).mtimeMs + "v4")
    .digest("hex")
    .slice(0, 10)}.json`;
  if (!existsSync(f))
    writeFileSync(
      f,
      JSON.stringify(await analyse({ id: "ABCDEFGH"[k]!, name: basename(c), path: resolve(c) }, await probe(c), {})),
    );
  const a = JSON.parse(readFileSync(f, "utf8")) as Analysis;
  a.asset.id = "ABCDEFGH"[k]!;
  a.asset.path = resolve(c);
  for (const w of a.words) void w;
  return a;
};
let bad = 0;
for (const id of ids) {
  const st = style(id),
    clips = opt("clip")?.split(",") ?? [st.inputs[0] === "audio" ? ".tmp/clips/voice17.m4a" : ".tmp/clips/talk17.mp4"],
    extra = opt("extra")?.split(",") ?? [],
    got = await Promise.all([...clips, ...extra].map(cached));
  let i = 0;
  let words: SpokenWord[] = got
    .slice(0, clips.length)
    .flatMap((g) => g.words.map((w) => ({ i: i++, asset: g.asset.id, text: w.text, s: w.s, e: w.e })));
  const assets = got.map((g) => g.asset);
  let script: string[] | null = null;
  if (!words.length) {
    script = [
      "This is the whole thing in action.",
      "Every step happens on one screen.",
      "It starts with a single click.",
      "Then the result shows up.",
      "That is all there is to it.",
    ];
    const s = scriptWords(script);
    words = s.words;
    assets.push({
      id: "script",
      name: "text",
      path: "",
      kind: "script",
      w: 0,
      h: 0,
      fps: 0,
      seconds: s.seconds,
      hasAudio: false,
      hdr: false,
      role: "voice",
      faces: [],
      quiet: [],
    });
  }
  const seed = Number(opt("seed") ?? 0),
    ctx = {
      style: st,
      aspect: "9:16" as Aspect,
      words,
      assets: assets.map((a) => ({ id: a.id, seconds: a.seconds, kind: a.kind })),
      said: words.map((w) => w.text).join(" "),
      script,
    };
  const draft = draftSchema.parse(
      rulePlan(
        words.map((w) => ({ i: w.i, t: w.text })),
        readStyle(styleDoc(st)),
        {
          seed,
          clips:
            extra.length || !got.some((g) => g.asset.role === "talk")
              ? assets
                  .filter(
                    (a) =>
                      a.kind === "video" &&
                      (extra.length
                        ? !clips.includes(a.name) && got.findIndex((g) => g.asset === a) >= clips.length
                        : true),
                  )
                  .map((a) => ({ id: a.id, seconds: a.seconds }))
              : [],
        },
      ),
    ),
    plan = repair(toPlan(draft, ctx), ctx);
  if (opt("variant")) plan.look.variant = opt("variant");
  if (opt("size")) plan.captions.size = Number(opt("size"));
  void planProblems;
  const times = (film: { scenes: { s: number; e: number }[]; seconds: number }) =>
    opt("at") ? opt("at")!.split(",").map(Number) : stillTimes(film, n);
  await Promise.all(
    shapes.map(async (a) => {
      const name = `${id}-${a.replace(":", "x")}`,
        work = resolve(".tmp/qa", name),
        t0 = Date.now();
      rmSync(work, { recursive: true, force: true });
      try {
        const r = await makeVideo({
            plan,
            words,
            assets,
            aspect: a,
            work,
            out: resolve(".tmp/out", `${name}.mp4`),
            ...(full ? {} : { stillsAt: times }),
          }),
          at = times(r.film),
          f = await stills(join(work, "film"), at, join(work, "stills"));
        await sheet(
          f,
          join(work, "sheet.jpg"),
          a === "16:9" ? 3 : Math.min(6, n),
          a === "16:9" ? 520 : a === "1:1" ? 300 : 260,
        );
        console.log(
          `${r.notes.length ? "!!" : "ok"} ${name} ${((Date.now() - t0) / 1000).toFixed(0)}s, ${r.film.scenes.length} scenes, ${r.seconds.toFixed(1)}s`,
        );
        for (const x of r.notes) {
          bad++;
          console.log("     ", x);
        }
      } catch (e) {
        bad++;
        console.log(`XX ${name}: ${String((e as Error).message).slice(0, 400)}`);
      }
    }),
  );
}
console.log(bad ? `${bad} things to look at` : "no problems found");
process.exit(0);
