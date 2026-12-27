import { balance } from "@/lib/credits";
import { db } from "@/lib/db";
import { route } from "@/lib/http";

export const GET = route("read", async (_r, { userId }) => ({
  balance: await balance(userId),
  entries: await db.creditEntry.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, kind: true, amount: true, note: true, createdAt: true },
  }),
}));
