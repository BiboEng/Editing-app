// Database rows -> what the browser may see. Nothing else about a project ever leaves the server.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { showsSpeaker, styles } from "@/engine/styles";
import { balance } from "./credits";
import { db, parse } from "./db";
import { env } from "./env";
import { changesSoFar, lastPlan, mainAssets, nextChangeCost, own, pictured, stylesFor } from "./flow";
import type {
  FileView,
  MessageView,
  ProjectCard,
  ProjectView,
  RenderView,
  Shape,
  StyleView,
  VideoView,
} from "./shapes";

const file = (a: {
  id: string;
  name: string;
  kind: string;
  seconds: number;
  bytes: number;
  width: number;
  height: number;
  state: string;
  posterKey: string | null;
  stripKey: string | null;
  peaks: string | null;
}): FileView => ({
  id: a.id,
  name: a.name,
  kind: a.kind as "video" | "audio",
  seconds: a.seconds,
  bytes: a.bytes,
  width: a.width,
  height: a.height,
  state: a.state,
  url: `/api/media/file/${a.id}`,
  poster: a.posterKey ? `/api/media/file-poster/${a.id}` : null,
  strip: a.stripKey ? `/api/media/file-strip/${a.id}` : null,
  peaks: a.peaks ? parse<number[]>(a.peaks, []) : null,
});
export { file as fileView };

export async function projectView(id: string, userId: string): Promise<ProjectView> {
  const p = await own(id, userId);
  const [files, messages, videos, jobs, credits, queue] = await Promise.all([
    db.asset.findMany({ where: { projectId: id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.message.findMany({ where: { projectId: id }, orderBy: { createdAt: "asc" } }),
    db.video.findMany({
      where: { projectId: id },
      orderBy: { position: "asc" },
      include: { versions: { orderBy: { number: "asc" }, include: { renders: { orderBy: { createdAt: "asc" } } } } },
    }),
    db.job.count({ where: { projectId: id, state: { in: ["queued", "running"] }, type: { not: "render" } } }),
    balance(userId),
    db.render.findMany({
      where: { state: { in: ["queued", "working"] } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    }),
  ]);
  const render = (r: (typeof videos)[number]["versions"][number]["renders"][number]): RenderView => ({
    id: r.id,
    shape: r.shape as Shape,
    state: r.state as RenderView["state"],
    stage: r.stage,
    progress: r.progress,
    cost: r.cost,
    error: r.error,
    url: r.key ? `/api/media/video/${r.id}` : null,
    poster: r.posterKey ? `/api/media/video-poster/${r.id}` : null,
    download: r.key ? `/api/media/video/${r.id}?download=1` : null,
    captions: r.key ? `/api/media/captions/${r.id}` : null,
    seconds: r.seconds,
    bytes: r.bytes,
    ahead:
      r.state === "queued"
        ? Math.max(
            0,
            queue.findIndex((q) => q.id === r.id),
          )
        : 0,
  });
  const last = videos.at(-1),
    done = last ? changesSoFar(last.versions) : 0;
  const vs: VideoView[] = videos.map((v) => {
    const plan = [...v.versions].reverse().find((x) => x.plan)?.plan,
      sid = plan ? (parse<{ style?: string }>(plan, {}).style ?? null) : p.styleId;
    return {
      id: v.id,
      title: v.title,
      position: v.position,
      styleId: sid,
      styleName: sid ? (styles().get(sid)?.name ?? null) : null,
      fileIds: parse<string[]>(v.assetIds, []),
      changeCost: nextChangeCost(changesSoFar(v.versions)),
      freeLeft: Math.max(0, env.freeChanges - changesSoFar(v.versions)),
      versions: v.versions.map((x) => ({
        id: x.id,
        number: x.number,
        request: x.request,
        summary: x.summary,
        renders: x.renders.map(render),
      })),
    };
  });
  // Which styles can be picked now, or which ones a finished video can be switched to.
  const picking = ["styles", "ready"].includes(p.state),
    from = picking
      ? await mainAssets(p)
      : p.state === "done" && last
        ? files.filter((f) => parse<string[]>(last.assetIds, []).includes(f.id))
        : [],
    seen = await pictured(from, picking || !last ? null : lastPlan(last)?.plan.music.asset),
    can = seen.length ? stylesFor(seen, picking ? p.mode : null).map((s) => s.id) : [];
  return {
    id: p.id,
    title: p.title,
    state: p.state,
    error: p.error,
    files: files.map(file),
    messages: messages.map((m): MessageView => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      kind: m.kind as MessageView["kind"],
      text: m.text,
      data: parse(m.data, {}),
      at: m.createdAt.toISOString(),
    })),
    videos: vs,
    credits,
    changeCost: nextChangeCost(done),
    freeLeft: Math.max(0, env.freeChanges - done),
    busy: jobs > 0,
    styles: can,
    onCamera: seen.some((f) => f.role === "talk"),
  };
}

export async function projectCards(userId: string): Promise<ProjectCard[]> {
  const ps = await db.project.findMany({
    where: { userId, OR: [{ messages: { some: {} } }, { assets: { some: {} } }] },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      assets: { orderBy: { position: "asc" }, take: 1 },
      videos: {
        include: {
          versions: {
            orderBy: { number: "desc" },
            include: { renders: { orderBy: { createdAt: "asc" } } },
          },
        },
      },
    },
  });
  return ps.map((p) => {
    const all = p.videos.flatMap((v) => v.versions).flatMap((v) => v.renders),
      r = all.find((x) => x.state === "done"),
      a = p.assets[0];
    return {
      id: p.id,
      title: p.title,
      // "done" only means nothing is running any more. Without a finished video it failed or was stopped.
      state: p.state === "done" && !r ? (all.some((x) => x.state === "failed") ? "failed" : "stopped") : p.state,
      updatedAt: p.updatedAt.toISOString(),
      poster: r?.posterKey ? `/api/media/video-poster/${r.id}` : a?.posterKey ? `/api/media/file-poster/${a.id}` : null,
      seconds: r?.seconds ?? a?.seconds ?? 0,
      videos: p.videos.length,
    };
  });
}

const ORDER = ["On camera", "Podcast", "Faceless", "YouTube"];
export const styleViews = (): StyleView[] =>
  [...styles().values()]
    .map((s) => {
      const has = (f: string) => existsSync(join(process.cwd(), "public/previews", f));
      return {
        id: s.id,
        name: s.name,
        group: s.group,
        about: s.about,
        aspect: s.aspect,
        inputs: s.inputs,
        wants: s.wants,
        comingSoon: s.comingSoon,
        voiceOnly: !showsSpeaker(s),
        preview: has(`${s.id}.mp4`) ? `/previews/${s.id}.mp4` : null,
        poster: has(`${s.id}.jpg`) ? `/previews/${s.id}.jpg` : null,
      };
    })
    .sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.name.localeCompare(b.name));
