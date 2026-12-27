import { cancel } from "@/lib/flow";
import { route } from "@/lib/http";

export const POST = route<{ id: string }>("misc", async (_r, { userId, params }) => {
  await cancel(userId, params.id);
});
