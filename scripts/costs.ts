// What videos really cost to make:  npm run costs [-- --days 30]
// AI cost and render time for each finished video, then averages for each style, to set prices from.
import { db } from "../src/lib/db";

const i = process.argv.indexOf("--days"),
  days = i > 0 ? Number(process.argv[i + 1]) || 30 : 30,
  since = new Date(Date.now() - days * 86_400_000),
  usd = (n: number) => `$${n.toFixed(4)}`,
  mins = (ms: number) => (ms >= 60_000 ? `${(ms / 60_000).toFixed(1)} min` : `${(ms / 1000).toFixed(0)} s`);
const projects = await db.project.findMany({
  where: { createdAt: { gte: since } },
  include: { aiCalls: true, assets: true, videos: { include: { versions: { include: { renders: true } } } } },
  orderBy: { createdAt: "asc" },
});
type Line = {
  made: string;
  style: string;
  upload: number;
  film: number;
  shapes: number;
  changes: number;
  ai: number;
  calls: number;
  render: number;
  failed: number;
  credits: number;
};
const lines: Line[] = projects.flatMap((p) => {
  const all = p.videos.flatMap((v) => v.versions.flatMap((x) => x.renders)),
    done = all.filter((r) => r.state === "done");
  if (!all.length) return [];
  return [
    {
      made: p.createdAt.toISOString().slice(0, 16).replace("T", " "),
      style: p.styleId ?? "",
      upload: p.assets.reduce((n, a) => n + a.seconds, 0),
      film: done.reduce((n, r) => n + r.seconds, 0),
      shapes: new Set(done.map((r) => r.shape)).size,
      changes: p.videos.reduce((n, v) => n + v.versions.filter((x) => x.request).length, 0),
      ai: p.aiCalls.reduce((n, c) => n + c.costUsd, 0),
      calls: p.aiCalls.length,
      render: done.reduce((n, r) => n + r.renderMs, 0),
      failed: all.filter((r) => r.state === "failed").length,
      credits: all.reduce((n, r) => n + (r.state === "done" ? r.cost : 0), 0),
    },
  ];
});
if (!lines.length) {
  console.log(`No videos in the last ${days} days.`);
  process.exit(0);
}
console.table(
  lines.map((l) => ({
    made: l.made,
    style: l.style,
    "uploaded s": Math.round(l.upload),
    "made s": Math.round(l.film),
    shapes: l.shapes,
    changes: l.changes,
    "AI cost": usd(l.ai),
    "AI calls": l.calls,
    "render time": mins(l.render),
    failed: l.failed,
    credits: l.credits,
  })),
);
const by = new Map<string, Line[]>();
for (const l of lines) by.set(l.style, [...(by.get(l.style) ?? []), l]);
console.table(
  [...by].map(([style, ls]) => {
    const film = ls.reduce((n, l) => n + l.film, 0) || 1,
      n = ls.length;
    return {
      style,
      videos: n,
      "AI cost each": usd(ls.reduce((x, l) => x + l.ai, 0) / n),
      "render time per second of video": `${(ls.reduce((x, l) => x + l.render, 0) / 1000 / film).toFixed(1)} s`,
    };
  }),
);
const ai = lines.reduce((n, l) => n + l.ai, 0),
  credits = lines.reduce((n, l) => n + l.credits, 0);
console.log(
  `\n${lines.length} projects, ${usd(ai)} of AI in total, ${credits} credits spent${credits ? `, ${usd(ai / credits)} of AI per credit` : ""}.`,
);
process.exit(0);
