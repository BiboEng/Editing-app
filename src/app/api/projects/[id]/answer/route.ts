import { z } from "zod";
import { answer } from "@/lib/flow";
import { route } from "@/lib/http";
import { projectView } from "@/lib/view";

const body = z.object({ messageId: z.string().max(60), value: z.string().trim().min(1).max(200) });
export const POST = route<{ id: string }>("send", async (r, { userId, params }) => {
  const b = body.parse(await r.json());
  await answer(params.id, userId, b.messageId, b.value);
  return projectView(params.id, userId);
});
