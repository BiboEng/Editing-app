import { z } from "zod";
import { ASPECTS } from "@/engine/plan";
import { db } from "@/lib/db";
import { route } from "@/lib/http";

const body = z.object({
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
  defaultShape: z.enum(ASPECTS).nullable(),
  captionSize: z.number().min(0.8).max(1.4),
});
const none = { accent: null, defaultShape: null, captionSize: 1 };
export const GET = route(
  "read",
  async (_r, { userId }) =>
    (await db.settings.findUnique({
      where: { userId },
      select: { accent: true, defaultShape: true, captionSize: true },
    })) ?? none,
);
export const PUT = route("misc", async (r, { userId }) => {
  const d = body.parse(await r.json());
  await db.settings.upsert({ where: { userId }, create: { userId, ...d }, update: d });
  return d;
});
