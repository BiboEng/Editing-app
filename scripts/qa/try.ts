// Try a plan on a clip:  npx tsx scripts/qa/try.ts <plan.json> [--aspect 1:1] [--stills 10 | --full] [--clip file] [--name out]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { type Analysis, analyse } from "../../src/engine/analyse";
import { makeVideo } from "../../src/engine/make";
import { type Aspect, checkPlan, type SpokenWord } from "../../src/engine/plan";
import { probe } from "../../src/engine/probe";
import { sheet, stills } from "../../src/engine/stills";

const args = process.argv.slice(2),
  opt = (k: string) => {
    const i = args.indexOf("--" + k);
    return i < 0 ? null : (args[i + 1] ?? "");
  },
  has = (k: string) => args.includes("--" + k);
const raw = JSON.parse(readFileSync(args[0]!, "utf8")),
  clips: string[] = opt("clip")?.split(",") ?? raw.clips ?? [".tmp/clips/talk60.mp4"];
delete raw.clips;
if (opt("style")) raw.style = opt("style");
const checked = checkPlan(raw);
if (!checked.ok) {
  console.error("plan is not valid:", checked.problems);
  process.exit(1);
}
const plan = checked.plan,
  aspect = (opt("aspect") ?? plan.aspect) as Aspect,
  name = opt("name") ?? `${plan.style}-${aspect.replace(":", "x")}`,
  work = resolve(".tmp/qa", name);
mkdirSync(".tmp/cache", { recursive: true });
const got: Analysis[] = [];
for (const [k, c] of clips.entries()) {
  const key = createHash("md5")
      .update(resolve(c) + statSync(c).mtimeMs + "v4")
      .digest("hex")
      .slice(0, 10),
    f = `.tmp/cache/${basename(c)}.${key}.json`;
  if (!existsSync(f))
    writeFileSync(
      f,
      JSON.stringify(await analyse({ id: "ABCDEFGH"[k]!, name: basename(c), path: resolve(c) }, await probe(c), {})),
    );
  got.push(JSON.parse(readFileSync(f, "utf8")));
}
let i = 0;
const words: SpokenWord[] = got.flatMap((g) =>
  g.words.map((w) => ({ i: i++, asset: g.asset.id, text: w.text, s: w.s, e: w.e })),
);
if (has("words")) {
  console.log(words.map((w) => `${w.i}:${w.text}`).join(" "));
  process.exit(0);
}
const t0 = Date.now(),
  full = has("full");
const r = await makeVideo({
  plan,
  words,
  assets: got.map((g) => g.asset),
  aspect,
  work,
  out: resolve(".tmp/out", `${name}.mp4`),
  ...(full ? {} : { stillsAt: () => [] }),
  workers: Number(opt("workers")) || undefined,
});
console.log(
  `${name}: ${r.seconds.toFixed(1)}s film, ${r.film.scenes.length} scenes, ${r.film.jumps.length} cuts, made in ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  JSON.stringify(r.ms),
);
for (const n of r.notes) console.log("  !", n);
if (full) {
  const n = Number(opt("stills")) || 12;
  const { ffmpeg } = await import("../../src/engine/ff");
  await ffmpeg([
    "-i",
    r.file,
    "-vf",
    `fps=${(n / r.seconds).toFixed(4)},scale=${aspect === "16:9" ? 480 : 270}:-2,tile=${aspect === "16:9" ? 4 : 6}x${Math.ceil(n / (aspect === "16:9" ? 4 : 6))}`,
    "-frames:v",
    "1",
    "-update",
    "1",
    "-q:v",
    "3",
    join(work, "sheet.jpg"),
  ]);
  console.log(join(work, "sheet.jpg"));
} else {
  const at =
    opt("at")?.split(",").map(Number) ??
    (() => {
      const n = Number(opt("stills")) || 10;
      return r.film.scenes.length >= n
        ? r.film.scenes.slice(0, n).map((s) => s.s + (s.e - s.s) * 0.7)
        : Array.from({ length: n }, (_, k) => ((k + 0.6) * r.seconds) / n);
    })();
  const f = await stills(join(work, "film"), at, join(work, "stills"));
  console.log(
    await sheet(
      f,
      join(work, "sheet.jpg"),
      aspect === "16:9" ? 4 : 5,
      aspect === "16:9" ? 480 : aspect === "1:1" ? 360 : 330,
    ),
  );
}
process.exit(0);
