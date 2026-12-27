import { z } from "zod";
import { send } from "@/lib/flow";
import { route } from "@/lib/http";
import { projectView } from "@/lib/view";

const body = z.object({
  text: z.string().trim().max(2000).default(""),
  files: z.array(z.string().max(60)).max(20).default([]),
  videoId: z.string().max(60).nullish(),
});
export const POST = route<{ id: string }>("send", async (r, { userId, params }) => {
  const b = body.parse(await r.json());
  await send(params.id, userId, b.text, b.files, b.videoId);
  return projectView(params.id, userId);
});
