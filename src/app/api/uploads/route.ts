import { randomUUID } from "node:crypto";
import { MediaRejected, probe } from "@/engine/probe";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { own } from "@/lib/flow";
import { Problem, route } from "@/lib/http";
import { storage, TooBig } from "@/lib/storage";
import { fileView } from "@/lib/view";

export const maxDuration = 600;
const tooBig = () =>
  new MediaRejected(
    "too_big",
    `This file is larger than ${env.maxMb >= 1024 ? `${(env.maxMb / 1024).toFixed(env.maxMb % 1024 ? 1 : 0)} GB` : `${env.maxMb} MB`}. Please export a smaller copy.`,
  );

/** One file per request, sent as the raw body. What it is gets decided here by looking inside it, not by its name. */
export const POST = route("upload", async (req, { userId }) => {
  const q = new URL(req.url).searchParams,
    projectId = q.get("project") ?? "",
    name =
      (q.get("name") ?? "file")
        .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, " ")
        .trim()
        .slice(0, 120) || "file";
  await own(projectId, userId);
  if (!req.body) throw new Problem(400, "The file didn't arrive. Please try again.", "empty");
  if (Number(req.headers.get("content-length") ?? 0) > env.maxMb * 1048576) throw tooBig();
  if ((await db.asset.count({ where: { projectId } })) >= env.maxFiles)
    throw new Problem(422, `You can add up to ${env.maxFiles} files to one project.`, "too_many");
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? "bin",
    key = `uploads/${randomUUID()}.${ext}`;
  try {
    const bytes = await storage.save(key, req.body, env.maxMb * 1048576).catch((e) => {
      throw e instanceof TooBig ? tooBig() : e;
    });
    if (!bytes) throw new Problem(400, "That file is empty.", "empty");
    const i = await probe(await storage.local(key), env.maxSeconds);
    return fileView(
      await db.asset.create({
        data: {
          userId,
          projectId,
          name,
          key,
          bytes,
          kind: i.kind,
          seconds: i.seconds,
          width: i.w,
          height: i.h,
          fps: i.fps,
          hasAudio: i.hasAudio,
          hdr: i.hdr,
        },
      }),
    );
  } catch (e) {
    await storage.remove(key).catch(() => {});
    throw e;
  }
});
