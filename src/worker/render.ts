import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writePlan, writeScript } from "@/ai/planner";
import { ffmpeg } from "@/engine/ff";
import { makeVideo } from "@/engine/make";
import { type Aspect, checkPlan, readPlan, scriptWords, SCRIPT } from "@/engine/plan";
import { charge, giveBack } from "@/lib/credits";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { briefOf, musicPath, pictured, planContext, tracksOf } from "@/lib/flow";
import { storage } from "@/lib/storage";

/** Put the project back to done or failed once nothing is running for it. */
export async function afterRender(projectId: string) {
  const all = await db.render.findMany({ where: { version: { video: { projectId } } }, select: { state: true } });
  if (all.some((r) => r.state === "queued" || r.state === "working")) return;
  await db.project.updateMany({
    where: { id: projectId, state: { in: ["working", "done", "failed"] } },
    data: { state: all.some((r) => r.state === "done") || all.length ? "done" : "ready" },
  });
}

export async function makeRender(o: { renderId: string; styleId?: string }) {
  const r = await db.render.findUnique({
    where: { id: o.renderId },
    include: { version: { include: { video: { include: { project: true } } } } },
  });
  if (!r || r.state === "done") return;
  const {
      version,
      version: {
        video,
        video: { project },
      },
    } = r,
    work = join(env.dataDir, "work", `render-${r.id}`),
    stop = new AbortController(),
    t0 = Date.now();
  if (r.state === "cancelled") {
    await giveBack(r.id, "Cancelled, credits returned");
    await afterRender(project.id);
    return;
  }
  await db.render.update({
    where: { id: r.id },
    data: { state: "working", stage: "planning", progress: 0, error: null },
  });
  // Progress is written at most about once a second. The same look tells us when the person pressed stop.
  let stage = "planning",
    progress = 0,
    dirty = true,
    busy = false;
  const tick = setInterval(() => {
    if (busy) return;
    busy = true;
    void (async () => {
      try {
        const now = await db.render.findUnique({ where: { id: r.id }, select: { state: true } });
        if (!now || now.state === "cancelled") {
          stop.abort(new Error("cancelled"));
          return;
        }
        if (dirty) {
          dirty = false;
          await db.render.update({ where: { id: r.id }, data: { stage, progress } });
        }
      } catch {
        /* try again on the next tick */
      } finally {
        busy = false;
      }
    })();
  }, 900);
  try {
    let plan = version.plan ? readPlan(version.plan) : null;
    const styleId = plan?.style ?? o.styleId ?? project.styleId;
    if (!styleId) throw new Error("No style was picked.");
    let c = await planContext(video, plan, styleId);
    if (!plan) {
      const brief = briefOf(project),
        files = await pictured(c.rows, brief.music),
        settings = await db.settings.findUnique({ where: { userId: project.userId } });
      let script: string[] | null = null;
      if (!c.words.length) {
        script = await writeScript({
          files,
          brief,
          style: c.style,
          seconds: Math.min(
            45,
            Math.max(
              10,
              c.assets.reduce((n, a) => n + a.seconds, 0),
            ),
          ),
          projectId: project.id,
          renderId: r.id,
          signal: stop.signal,
        });
        const s = scriptWords(script);
        c.words = s.words;
        c.assets.push({
          id: SCRIPT,
          name: "On-screen text",
          path: "",
          kind: "script",
          w: 0,
          h: 0,
          fps: 0,
          seconds: s.seconds,
          hasAudio: false,
          hdr: false,
          role: "voice",
          faces: [],
          quiet: [],
        });
        c.said = script.join(" ");
      }
      plan = await writePlan({
        style: c.style,
        aspect: r.shape as Aspect,
        words: c.words,
        assets: c.assets.map((a) => ({ id: a.id, seconds: a.seconds, kind: a.kind })),
        said: `${c.said} ${brief.description} ${files.map((f) => f.summary ?? "").join(" ")}`,
        script,
        accent: settings?.accent,
        captionSize: settings?.captionSize,
        tracks: await tracksOf(project.id, c.words),
        music: brief.music,
        files,
        brief,
        projectId: project.id,
        renderId: r.id,
        signal: stop.signal,
      });
      const ok = checkPlan(plan);
      if (!ok.ok) throw new Error(`The plan is not valid: ${ok.problems[0]?.path} ${ok.problems[0]?.message}`);
      await db.version.update({ where: { id: version.id }, data: { plan: JSON.stringify(plan) } });
      c = await planContext(video, plan, styleId);
    }
    stop.signal.throwIfAborted();
    const out = join(work, "out.mp4"),
      made = await makeVideo({
        plan,
        words: c.words,
        assets: c.assets,
        music: await musicPath(plan, project.id),
        aspect: r.shape as Aspect,
        work: join(work, "w"),
        out,
        signal: stop.signal,
        onStage: (s, f) => {
          if (s !== stage || Math.abs(f - progress) >= 0.01) {
            stage = s;
            progress = f;
            dirty = true;
          }
        },
      });
    const key = `videos/${r.id}.mp4`,
      poster = join(work, "poster.jpg");
    mkdirSync(work, { recursive: true });
    const bytes = await storage.put(key, out);
    const posterKey = await ffmpeg(
      [
        "-ss",
        Math.min(made.seconds * 0.35, made.seconds - 0.2).toFixed(2),
        "-i",
        out,
        "-frames:v",
        "1",
        "-update",
        "1",
        "-vf",
        "scale='min(960,iw)':-2",
        "-q:v",
        "4",
        poster,
      ],
      { timeout: 30 },
    )
      .then(async () => {
        await storage.put(`posters/${r.id}.jpg`, poster);
        return `posters/${r.id}.jpg`;
      })
      .catch(() => null);
    const done = await db.render.updateMany({
      where: { id: r.id, state: "working" },
      data: {
        state: "done",
        stage: null,
        progress: 1,
        key,
        posterKey,
        bytes,
        seconds: made.seconds,
        renderMs: Date.now() - t0,
        timings: JSON.stringify(made.ms),
        notes: made.notes.length ? JSON.stringify(made.notes.slice(0, 20)) : null,
        finishedAt: new Date(),
      },
    });
    if (done.count) await charge(r.id);
    else await giveBack(r.id, "Cancelled, credits returned");
    await db.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } });
  } catch (e) {
    if (stop.signal.aborted) {
      await giveBack(r.id, "Cancelled, credits returned");
      await afterRender(project.id);
      return;
    }
    throw e;
  } finally {
    clearInterval(tick);
    if (!process.env.KEEP_WORK) rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
  await afterRender(project.id);
}
