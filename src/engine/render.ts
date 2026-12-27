import { fork } from "node:child_process";
import { rmSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { chromePath } from "./browser";
import { ROOT } from "./paths";
import { FPS } from "./plan";

/** Browsers that draw one film together. More than half the cores slows each of them down. */
export const drawWorkers = () =>
  Number(process.env.RENDER_WORKERS) || Math.max(1, Math.min(6, Math.floor(cpus().length / 2)));

export function drawFilm(o: {
  dir: string;
  out: string;
  workers?: number;
  quality?: "draft" | "standard" | "high";
  crf?: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}) {
  return new Promise<void>((ok, no) => {
    const arg = JSON.stringify({
      dir: o.dir,
      out: o.out,
      fps: FPS,
      quality: o.quality ?? "standard",
      workers: o.workers ?? drawWorkers(),
      crf: o.crf ?? 20,
    });
    const p = fork(join(ROOT, "src/engine/render-child.mjs"), [arg], {
      stdio: ["ignore", process.env.RENDER_LOG ? "inherit" : "ignore", "pipe", "ipc"],
      execArgv: [],
      env: {
        ...process.env,
        PRODUCER_HEADLESS_SHELL_PATH: chromePath(),
        ...(process.platform === "win32"
          ? { PRODUCER_WINDOWS_BEGINFRAME: "true", PRODUCER_FORCE_SCREENSHOT: "false" }
          : {}),
      },
    });
    let err = "",
      failed = "",
      finished = false,
      last = Date.now();
    const stop = (why: string) => {
        failed ||= why;
        p.kill("SIGKILL");
      },
      quit = () => stop("cancelled"),
      watch = setInterval(() => {
        if (Date.now() - last > 300_000) stop("The render stopped making progress.");
      }, 5000);
    o.signal?.addEventListener("abort", quit, { once: true });
    p.stderr?.on("data", (b) => {
      err = (err + b).slice(-3000);
    });
    p.on("message", (m: { progress?: number; done?: boolean; error?: string }) => {
      last = Date.now();
      if (m.progress !== undefined) o.onProgress?.(m.progress / 100);
      if (m.done) finished = true;
      if (m.error) failed ||= m.error;
    });
    p.on("error", (e) => {
      failed ||= e.message;
    });
    p.on("exit", () => {
      clearInterval(watch);
      o.signal?.removeEventListener("abort", quit);
      if (finished) ok();
      else {
        rmSync(o.out, { force: true });
        no(new Error(failed || err.trim().split("\n").slice(-4).join("\n") || "The render stopped."));
      }
    });
  });
}
