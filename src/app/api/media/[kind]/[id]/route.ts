import { captionsFor } from "@/lib/captions";
import { db } from "@/lib/db";
import { notFound, route } from "@/lib/http";
import { storage } from "@/lib/storage";

const TYPES: Record<string, string> = {
  mp4: "video/mp4",
  mov: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mkv: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
  jpg: "image/jpeg",
};

/** Files and videos, only for the person they belong to. Supports ranges, so players can jump around. */
export const GET = route<{ kind: string; id: string }>("read", async (req, { userId, params }) => {
  let key: string | null = null,
    name = "video.mp4";
  if (params.kind.startsWith("file")) {
    const a = await db.asset.findFirst({ where: { id: params.id, userId } });
    key = !a
      ? null
      : params.kind === "file"
        ? (a.playKey ?? a.key)
        : params.kind === "file-strip"
          ? a.stripKey
          : a.posterKey;
    name = a?.name ?? name;
  } else if (params.kind === "video" || params.kind === "video-poster") {
    const r = await db.render.findFirst({
      where: { id: params.id, version: { video: { project: { userId } } } },
      include: { version: { include: { video: true } } },
    });
    key = !r ? null : params.kind === "video" ? r.key : r.posterKey;
    if (r)
      name = `${r.version.video.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "video"} ${r.shape.replace(":", "x")} v${r.version.number}.mp4`;
  }
  if (params.kind === "captions") {
    const r = await db.render.findFirst({
        where: { id: params.id, state: "done", version: { video: { project: { userId } } } },
        include: { version: { include: { video: true } } },
      }),
      text = r ? await captionsFor(r.id) : null;
    if (!r || !text) throw notFound();
    const title = `${r.version.video.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "video"}.srt`;
    return new Response(text, {
      headers: {
        "Content-Type": "application/x-subrip; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `attachment; filename="${title.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(title)}`,
      },
    });
  }
  const size = key ? await storage.size(key) : null;
  if (!key || size === null) throw notFound();
  const h = new Headers({
    "Content-Type": TYPES[key.split(".").pop()!] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; media-src 'self'; sandbox",
  });
  if (new URL(req.url).searchParams.has("download"))
    h.set(
      "Content-Disposition",
      `attachment; filename="${name.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])),
      end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    if (start > end || start >= size)
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    h.set("Content-Range", `bytes ${start}-${end}/${size}`);
    h.set("Content-Length", String(end - start + 1));
    return new Response(await storage.read(key, { start, end }), { status: 206, headers: h });
  }
  h.set("Content-Length", String(size));
  return new Response(await storage.read(key), { headers: h });
});
