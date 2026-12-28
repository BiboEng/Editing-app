import { z } from "zod";
import { chooseStyle } from "@/lib/flow";
import { route } from "@/lib/http";
import { projectView } from "@/lib/view";

export const POST = route<{ id: string }>("send", async (r, { userId, params }) => {
  const b = z.object({ styleId: z.string().max(60), videoId: z.string().max(60).nullish() }).parse(await r.json());
  await chooseStyle(params.id, userId, b.styleId, b.videoId);
  return projectView(params.id, userId);
});
