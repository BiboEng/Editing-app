import { make } from "@/lib/flow";
import { route } from "@/lib/http";
import { projectView } from "@/lib/view";

export const POST = route<{ id: string }>("make", async (_r, { userId, params }) => {
  await make(params.id, userId);
  return projectView(params.id, userId);
});
