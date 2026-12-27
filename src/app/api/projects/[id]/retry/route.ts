import { db } from "@/lib/db";
import { own } from "@/lib/flow";
import { enqueue } from "@/lib/jobs";
import { Problem, route } from "@/lib/http";
import { projectView } from "@/lib/view";

/** Try the step that failed once more. Nothing is charged for looking at files. */
export const POST = route<{ id: string }>("send", async (_r, { userId, params }) => {
  const p = await own(params.id, userId),
    last = await db.job.findFirst({
      where: { projectId: p.id, state: "failed", type: { in: ["analyse", "understand", "suggest"] } },
      orderBy: { createdAt: "desc" },
    });
  if (p.state !== "failed" || !last) throw new Problem(409, "There is nothing to try again here.", "state");
  const got = await db.project.updateMany({
    where: { id: p.id, state: "failed" },
    data: { state: last.type === "suggest" ? "thinking" : "analysing", error: null },
  });
  if (got.count) await enqueue(db, p.id, last.type as "analyse", JSON.parse(last.payload) as object);
  return projectView(p.id, userId);
});
