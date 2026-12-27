import { z } from "zod";
import { chooseStyle } from "@/lib/flow";
import { route } from "@/lib/http";
import { projectView } from "@/lib/view";

export const POST = route<{ id: string }>("send", async (r, { userId, params }) => {
  await chooseStyle(params.id, userId, z.object({ styleId: z.string().max(60) }).parse(await r.json()).styleId);
  return projectView(params.id, userId);
});
