"use client";
import { ArrowUp, AudioLines, Loader2, Upload as UploadIcon, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { mmss } from "@/lib/shapes";
import { ACCEPT, type Upload } from "./use-uploads";

function Chip({ u, onRemove }: { u: Upload; onRemove: () => void }) {
  const failed = u.state === "failed",
    busy = u.state === "waiting" || u.state === "sending" || u.state === "checking",
    pct = Math.round(u.progress * 100);
  return (
    <li
      className={`relative flex min-w-0 items-center gap-3 overflow-hidden rounded-[18px] p-2 pr-1 ${failed ? "bg-alarm/6" : "bg-mist"}`}
    >
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-line/70 text-slate">
        {u.kind === "video" && u.preview && !failed ? (
          <video
            src={`${u.preview}#t=0.5`}
            muted
            playsInline
            preload="metadata"
            tabIndex={-1}
            aria-hidden
            className="size-full object-cover"
          />
        ) : (
          <AudioLines size={20} strokeWidth={1.8} aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block truncate font-medium">{u.name}</span>
        <span className={failed ? "block text-alarm" : "block truncate text-slate"} role={failed ? "alert" : undefined}>
          {failed
            ? u.error
            : u.state === "ready"
              ? `${mmss(u.file!.seconds)}, ready`
              : u.state === "checking"
                ? "Checking the file"
                : u.state === "sending"
                  ? `Uploading ${pct}%`
                  : "Starting"}
        </span>
        {busy && (
          <span
            role="progressbar"
            aria-label={`Uploading ${u.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="mt-1.5 block h-1 overflow-hidden rounded-full bg-line"
          >
            <span
              className={`block h-full rounded-full bg-signal/70 transition-[width] duration-300 ${u.state === "checking" ? "breathe" : ""}`}
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${u.name}`}
        className="btn-ghost grid size-10 shrink-0 place-items-center rounded-xl"
      >
        <X size={17} strokeWidth={2} />
      </button>
    </li>
  );
}

export function Composer({
  uploads,
  text,
  setText,
  onFiles,
  onRemove,
  onSend,
  sending,
  placeholder,
  note,
}: {
  uploads: Upload[];
  text: string;
  setText: (s: string) => void;
  onFiles: (f: File[]) => void;
  onRemove: (u: Upload) => void;
  onSend: () => void;
  sending: boolean;
  placeholder: string;
  note?: string;
}) {
  const input = useRef<HTMLInputElement>(null),
    area = useRef<HTMLTextAreaElement>(null),
    busy = uploads.some((u) => ["waiting", "sending", "checking"].includes(u.state)),
    ready = uploads.some((u) => u.state === "ready"),
    can = !sending && !busy && (ready || !!text.trim());
  useEffect(() => {
    const a = area.current;
    if (!a) return;
    a.style.height = "auto";
    a.style.height = `${Math.min(168, a.scrollHeight)}px`;
  }, [text]);
  return (
    <div className="rounded-[28px] bg-white p-3 shadow-float transition-shadow focus-within:shadow-[0_0_0_2px_var(--color-signal),var(--shadow-float)]">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => input.current?.click()} className="btn btn-plain">
          <UploadIcon size={18} strokeWidth={1.9} aria-hidden />
          Upload
        </button>
        <span className="hidden text-sm text-slate sm:block">{note}</span>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          aria-label="Choose video or sound files"
          onChange={(e) => {
            const f = [...(e.target.files ?? [])];
            e.target.value = "";
            if (f.length) onFiles(f);
          }}
        />
      </div>
      {uploads.length > 0 && (
        <ul
          aria-label="Files to send"
          className={`mt-3 grid max-h-52 gap-2 overflow-y-auto ${uploads.length > 1 ? "sm:grid-cols-2" : ""}`}
        >
          {uploads.map((u) => (
            <Chip key={u.id} u={u} onRemove={() => onRemove(u)} />
          ))}
        </ul>
      )}
      <div className="mt-1.5 flex items-end gap-2">
        <textarea
          ref={area}
          value={text}
          rows={1}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (can) onSend();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="max-h-42 min-h-12 flex-1 resize-none bg-transparent px-2 py-3 leading-6 outline-none placeholder:text-slate"
        />
        <button
          type="button"
          onClick={onSend}
          disabled={!can}
          aria-label="Send"
          className="btn btn-main size-12 shrink-0 rounded-[18px] p-0 disabled:bg-line disabled:text-slate disabled:opacity-100"
        >
          {sending || busy ? (
            <Loader2 size={20} className="animate-spin" aria-hidden />
          ) : (
            <ArrowUp size={21} strokeWidth={2.2} aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}
