// Files that were uploaded and never sent. They stay for a week, so a closed page can be opened again, and then they go.
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";

export const KEEP_UNSENT_DAYS = 7;

/** Remove uploads that were never sent and the empty projects they leave behind. Nothing that was sent is touched. */
export async function cleanUp(now = Date.now()): Promise<number> {
  const before = new Date(now - KEEP_UNSENT_DAYS * 86_400_000),
    old = await db.asset.findMany({ where: { state: "uploaded", createdAt: { lt: before } } });
  let n = 0;
  for (const a of old) {
    // The state is checked again as it goes: it may have been sent a moment ago.
    const gone = await db.asset.deleteMany({ where: { id: a.id, state: "uploaded" } });
    if (!gone.count) continue;
    n++;
    for (const k of [a.key, a.playKey, a.posterKey, a.stripKey, a.analysisKey])
      if (k) await storage.remove(k).catch(() => {});
  }
  await db.project.deleteMany({
    where: {
      state: "new",
      updatedAt: { lt: before },
      messages: { none: {} },
      assets: { none: {} },
      videos: { none: {} },
    },
  });
  return n;
}
