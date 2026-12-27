import { z } from "zod";
import { db } from "@/lib/db";
import { own } from "@/lib/flow";
import { giveBack } from "@/lib/credits";
import { route } from "@/lib/http";
import { storage } from "@/lib/storage";
import { projectView } from "@/lib/view";

type P = { id: string };
export const GET = route<P>("read", (_r, { userId, params }) => projectView(params.id, userId));
export const PATCH = route<P>("misc", async (r, { userId, params }) => {
  const { title } = z.object({ title: z.string().trim().min(1).max(80) }).parse(await r.json());
  await own(params.id, userId);
  await db.project.update({ where: { id: params.id }, data: { title } });
});
export const DELETE = route<P>("misc", async (_r, { userId, params }) => {
  await own(params.id, userId);
  const files = await db.asset.findMany({ where: { projectId: params.id } }),
    renders = await db.render.findMany({ where: { version: { video: { projectId: params.id } } } });
  // Anything still being made is stopped and paid back before its record goes.
  for (const x of renders)
    if (x.state === "queued" || x.state === "working") {
      await db.render.update({ where: { id: x.id }, data: { state: "cancelled" } });
      await giveBack(x.id, "Project deleted, credits returned");
    }
  await db.project.delete({ where: { id: params.id } });
  for (const k of [
    ...files.flatMap((f) => [f.key, f.playKey, f.posterKey, f.stripKey, f.analysisKey]),
    ...renders.flatMap((x) => [x.key, x.posterKey]),
  ])
    if (k) await storage.remove(k).catch(() => {});
});
