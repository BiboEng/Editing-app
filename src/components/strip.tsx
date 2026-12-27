"use client";
import type { FileView } from "@/lib/shapes";

/** Progress drawn on the person's own footage: a row of its frames turns from grey to colour. Sound files show their waveform. */
export function Strip({ file, value, busy, label }: { file?: FileView; value: number; busy?: boolean; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100),
    clip = { clipPath: `inset(0 ${100 - pct}% 0 0)`, transition: "clip-path 0.9s linear" };
  const bars = (cls: string) => (
    <span className="flex h-full items-center gap-[3px] px-3">
      {(file?.peaks ?? Array.from({ length: 48 }, (_, i) => 0.3 + 0.25 * Math.sin(i * 0.9))).map((p, i) => (
        <span key={i} className={`flex-1 rounded-full ${cls}`} style={{ height: `${Math.round(12 + p * 76)}%` }} />
      ))}
    </span>
  );
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={busy ? undefined : pct}
      className={`relative h-[74px] overflow-hidden rounded-[18px] bg-line/60 ${busy ? "breathe" : ""}`}
    >
      {file?.strip ? (
        <>
          <img src={file.strip} alt="" className="absolute inset-0 size-full object-cover opacity-45 grayscale" />
          <img
            src={file.strip}
            alt=""
            className="absolute inset-0 size-full object-cover"
            style={busy ? { clipPath: "inset(0 100% 0 0)" } : clip}
          />
        </>
      ) : (
        <>
          <span className="absolute inset-0">{bars("bg-slate/25")}</span>
          <span className="absolute inset-0" style={busy ? { clipPath: "inset(0 100% 0 0)" } : clip}>
            {bars("bg-signal/70")}
          </span>
        </>
      )}
      {!busy && pct > 0 && pct < 100 && (
        <span
          className="absolute inset-y-0 w-[3px] rounded-full bg-white shadow-[0_0_0_1px_rgb(54_60_69/0.25)]"
          style={{ left: `calc(${pct}% - 1.5px)`, transition: "left 0.9s linear" }}
          aria-hidden
        />
      )}
    </div>
  );
}
