import { db } from "@/lib/db";
import { notFound, Problem, route } from "@/lib/http";
import { storage } from "@/lib/storage";

/** Take back a file before it is sent. */
export const DELETE = route<{ id: string }>("misc", async (_r, { userId, params }) => {
  const a = await db.asset.findFirst({ where: { id: params.id, userId } });
  if (!a) throw notFound();
  if (a.state !== "uploaded") throw new Problem(409, "This file is already part of your video.", "state");
  await db.asset.delete({ where: { id: a.id } });
  await storage.remove(a.key);
});
