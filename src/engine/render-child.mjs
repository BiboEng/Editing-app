// Draws one composed film to a silent MP4. Runs as its own process, so a crash or a cancel never takes the worker down.
process.env.HYPERFRAMES_NO_TELEMETRY = "1"; process.env.DO_NOT_TRACK = "1"; process.env.HYPERFRAMES_NO_UPDATE_CHECK = "1"; process.env.PRODUCER_RESTRICT_PAGE_NETWORK ??= "true";
const { createRenderJob, executeRenderJob } = await import("@hyperframes/producer");
const o = JSON.parse(process.argv[2]), quiet = { info() {}, debug() {}, warn() {}, error() {}, log() {}, trace() {} };
const job = createRenderJob({ fps: o.fps, quality: o.quality, format: "mp4", workers: o.workers, hdrMode: "force-sdr", ...(o.crf ? { crf: o.crf, maxBitrate: "6M", bufferSize: "12M" } : {}), logger: process.env.RENDER_LOG ? undefined : quiet });
try {
  let last = -1;
  await executeRenderJob(job, o.dir, o.out, (j) => { const p = Math.round(j.progress); if (p !== last) { last = p; process.send?.({ progress: p, status: j.status }); } });
  process.send?.({ done: true, outcome: job.outcome ?? "completed" }, () => process.exit(0));
} catch (e) {
  process.send?.({ error: String(e?.message ?? e).slice(0, 2000) }, () => process.exit(1));
}
