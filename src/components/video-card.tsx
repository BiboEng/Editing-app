"use client";
import { Download, RotateCcw, Square } from "lucide-react";
import { useState } from "react";
import {
  type FileView,
  plural,
  type RenderView,
  type Shape,
  SHAPES,
  STAGES,
  type VersionView,
  type VideoView,
} from "@/lib/shapes";
import { api } from "./api";
import { Strip } from "./strip";

const RATIO: Record<Shape, string> = { "9:16": "9 / 16", "1:1": "1 / 1", "16:9": "16 / 9" },
  WIDTH: Record<Shape, string> = { "9:16": "max-w-[330px]", "1:1": "max-w-[440px]", "16:9": "max-w-[640px]" };
/** Each step's share of the wait, so the strip moves steadily and never jumps back. */
const SPAN: Record<string, [number, number]> = {
  waiting: [0, 0],
  planning: [0.01, 0.06],
  cutting: [0.06, 0.14],
  cutout: [0.14, 0.34],
  building: [0.34, 0.37],
  sound: [0.37, 0.4],
  drawing: [0.4, 0.97],
  finishing: [0.97, 1],
};
const overall = (r: RenderView) => {
  const [a, b] = SPAN[r.stage ?? "waiting"] ?? [0, 0];
  return a + (b - a) * (r.stage === "planning" ? 0.5 : r.progress);
};
const Frame = ({ shape }: { shape: Shape }) => (
  <span
    aria-hidden
    className="inline-block rounded-[3px] border-[1.75px] border-current"
    style={{
      width: shape === "9:16" ? 9 : shape === "1:1" ? 13 : 17,
      height: shape === "9:16" ? 16 : shape === "1:1" ? 13 : 10,
    }}
  />
);

export function VideoCard({
  video,
  version,
  file,
  latest,
  showTitle,
  onChanged,
  onError,
}: {
  video: VideoView;
  version: VersionView;
  file?: FileView;
  latest: boolean;
  showTitle: boolean;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const first = version.renders[0],
    [shape, setShape] = useState<Shape>(first?.shape ?? "9:16"),
    [busy, setBusy] = useState(false),
    r = version.renders.find((x) => x.shape === shape) ?? null,
    finished = version.renders.some((x) => x.state === "done");
  const act = async (url: string, body: object = {}) => {
    setBusy(true);
    try {
      await api(url, { body });
      onChanged();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const name = [showTitle ? video.title : null, version.number > 1 ? `Version ${version.number}` : null]
    .filter(Boolean)
    .join(", ");
  return (
    <section
      aria-label={name || "Your video"}
      className={`panel w-full p-3 ${WIDTH[shape]} transition-[max-width] duration-500 ease-out`}
    >
      {name && <p className="px-1.5 pt-0.5 pb-2.5 text-sm font-medium">{name}</p>}
      {r?.state === "done" && r.url ? (
        <video
          key={r.id}
          src={r.url}
          poster={r.poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          className="w-full rounded-[18px]"
          style={{ aspectRatio: RATIO[shape] }}
          aria-label={`${video.title}, ${SHAPES.find((s) => s.id === shape)!.name.toLowerCase()}`}
        />
      ) : r && (r.state === "queued" || r.state === "working") ? (
        <div className="p-1">
          <Strip file={file} value={overall(r)} busy={r.state === "queued"} label="Making your video" />
          <p className="mt-3 flex items-baseline justify-between gap-3 px-0.5" aria-live="polite">
            <span className="font-medium">
              {r.state === "queued"
                ? r.ahead
                  ? `Waiting. ${plural(r.ahead, "video")} ahead of yours`
                  : "Starting"
                : STAGES[r.stage ?? "planning"]}
            </span>
            {r.state === "working" && (
              <span className="text-sm tabular-nums text-slate">{Math.round(overall(r) * 100)}%</span>
            )}
          </p>
          <p className="mt-0.5 px-0.5 text-sm text-slate">You can close this page. It keeps going.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(`/api/renders/${r.id}/cancel`)}
            className="btn btn-ghost mt-2 -ml-2 min-h-10 px-3 text-sm"
          >
            <Square size={13} fill="currentColor" aria-hidden />
            Stop
          </button>
        </div>
      ) : r && (r.state === "failed" || r.state === "cancelled") ? (
        <div className="p-2">
          <p role={r.state === "failed" ? "alert" : undefined} className="leading-relaxed">
            {r.state === "cancelled" ? `Stopped.${r.cost ? " Your credits are back." : ""}` : r.error}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => act(`/api/renders/${r.id}/retry`)}
            className="btn btn-plain mt-3"
          >
            <RotateCcw size={16} aria-hidden />
            Try again{r.cost ? ` (${plural(r.cost, "credit")})` : ""}
          </button>
        </div>
      ) : (
        <div
          className="grid place-items-center gap-3 rounded-[18px] bg-mist p-6 text-center"
          style={{ aspectRatio: shape === "9:16" ? "4 / 5" : RATIO[shape] }}
        >
          <div>
            <p className="mb-3 text-slate">Same edit, rearranged for {SHAPES.find((s) => s.id === shape)!.use}.</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => act(`/api/versions/${version.id}/shape`, { shape })}
              className="btn btn-main"
            >
              Make it {SHAPES.find((s) => s.id === shape)!.name.toLowerCase()} (free)
            </button>
          </div>
        </div>
      )}
      {finished && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Shape" className="flex rounded-2xl bg-mist p-1">
            {SHAPES.map((s) => {
              const x = version.renders.find((q) => q.shape === s.id),
                on = shape === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  title={`${s.name}: ${s.use}`}
                  onClick={() => setShape(s.id)}
                  className={`flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm transition-colors ${on ? "bg-white font-medium shadow-soft" : "text-slate hover:text-graphite"}`}
                >
                  <Frame shape={s.id} />
                  {s.name}
                  {x && (x.state === "queued" || x.state === "working") && (
                    <span className="breathe size-1.5 rounded-full bg-signal" aria-label="being made" />
                  )}
                </button>
              );
            })}
          </div>
          {r?.state === "done" && r.download && (
            <a href={r.download} download className={`btn ${latest ? "btn-main" : "btn-plain"} min-h-11`}>
              <Download size={17} strokeWidth={2} aria-hidden />
              Download
            </a>
          )}
        </div>
      )}
      {r?.state === "done" && r.captions && (
        <p className="mt-1 px-1.5 text-sm text-slate">
          <a
            href={r.captions}
            download
            className="inline-block py-1.5 underline underline-offset-4 hover:text-graphite"
          >
            Captions file (.srt)
          </a>
          , for YouTube
        </p>
      )}
    </section>
  );
}
