import { z } from "zod";
import { ASPECTS } from "@/engine/plan";
import { addShape } from "@/lib/flow";
import { route } from "@/lib/http";

export const POST = route<{ id: string }>("make", async (r, { userId, params }) =>
  addShape(userId, params.id, z.object({ shape: z.enum(ASPECTS) }).parse(await r.json()).shape),
);
