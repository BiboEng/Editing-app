import { retryRender } from "@/lib/flow";
import { route } from "@/lib/http";

export const POST = route<{ id: string }>("make", (_r, { userId, params }) => retryRender(userId, params.id));
