import { db } from "@/lib/db";
import { route } from "@/lib/http";
import { projectCards } from "@/lib/view";

export const GET = route("read", async (_r, { userId }) => ({ projects: await projectCards(userId) }));
export const POST = route("create", async (_r, { userId }) => {
  // An empty project is reused, so opening the page many times leaves nothing behind.
  const empty = await db.project.findFirst({
    where: { userId, state: "new", messages: { none: {} }, assets: { none: {} } },
    select: { id: true },
  });
  return { id: empty?.id ?? (await db.project.create({ data: { userId } })).id };
});
