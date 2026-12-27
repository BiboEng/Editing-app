// One place that opens the local models, so each is loaded once per process.
import { cpus } from "node:os";
import { join } from "node:path";
import * as ort from "onnxruntime-node";
import { MODELS } from "./paths";

const open = new Map<string, Promise<ort.InferenceSession>>();

export function session(file: string, o: { threads?: number } = {}) {
  let s = open.get(file);
  if (!s) {
    s = ort.InferenceSession.create(join(MODELS, file), {
      executionProviders: ["cpu"],
      graphOptimizationLevel: "all",
      intraOpNumThreads: o.threads ?? Math.max(2, Math.min(8, cpus().length - 1)),
      logSeverityLevel: 3,
    });
    open.set(file, s);
    s.catch(() => open.delete(file));
  }
  return s;
}

/** Let go of a model's memory once a step is done with it. */
export async function release(file: string) {
  const s = open.get(file);
  if (!s) return;
  open.delete(file);
  await (await s.catch(() => null))?.release().catch(() => {});
}
export { ort };
