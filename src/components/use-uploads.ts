"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FileView } from "@/lib/shapes";
import { mmss } from "@/lib/shapes";
import { api } from "./api";

export interface Upload {
  id: string;
  name: string;
  size: number;
  kind: "video" | "audio";
  preview: string;
  progress: number;
  state: "waiting" | "sending" | "checking" | "ready" | "failed";
  error: string | null;
  file?: FileView;
}
export const ACCEPT =
  "video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,video/x-m4v,video/3gpp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac,.mp4,.mov,.m4v,.webm,.mkv,.avi,.3gp,.mp3,.wav,.m4a,.aac,.ogg,.flac";
const KNOWN = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2|ts|mts|mp3|wav|m4a|aac|ogg|oga|flac|aif|aiff)$/i,
  AUDIO = /\.(mp3|wav|m4a|aac|ogg|oga|flac|aif|aiff)$/i;

/** Length as the browser sees it, or null when it can't tell. The server always checks again. */
const lengthOf = (url: string, kind: "video" | "audio") =>
  new Promise<number | null>((ok) => {
    const m = document.createElement(kind),
      end = (v: number | null) => {
        m.removeAttribute("src");
        m.load();
        ok(v);
      },
      t = setTimeout(() => end(null), 6000);
    m.preload = "metadata";
    m.onloadedmetadata = () => {
      clearTimeout(t);
      end(Number.isFinite(m.duration) ? m.duration : null);
    };
    m.onerror = () => {
      clearTimeout(t);
      end(null);
    };
    m.src = url;
  });

/** A file that arrived earlier and was never sent, for when the page is opened again. */
const waiting = (f: FileView): Upload => ({
  id: f.id,
  name: f.name,
  size: f.bytes,
  kind: f.kind,
  preview: f.url,
  progress: 1,
  state: "ready",
  error: null,
  file: f,
});

export function useUploads(o: {
  getProject: () => Promise<string>;
  maxSeconds: number;
  maxMb: number;
  maxFiles: number;
  unsent?: FileView[];
}) {
  const [list, setList] = useState<Upload[]>(() => (o.unsent ?? []).map(waiting)),
    files = useRef(new Map<string, File>()),
    live = useRef(new Map<string, XMLHttpRequest>()),
    opt = useRef(o);
  opt.current = o;
  const patch = useCallback(
    (id: string, p: Partial<Upload>) => setList((l) => l.map((u) => (u.id === id ? { ...u, ...p } : u))),
    [],
  );
  useEffect(() => {
    const map = live.current;
    return () => {
      for (const x of map.values()) x.abort();
    };
  }, []);

  const start = useCallback(
    async (u: Upload) => {
      const f = files.current.get(u.id);
      if (!f) return;
      const secs = await lengthOf(u.preview, u.kind);
      if (secs !== null && secs > opt.current.maxSeconds + 0.75) {
        patch(u.id, {
          state: "failed",
          error: `This is ${mmss(secs)} long. Files can be up to ${mmss(opt.current.maxSeconds)}, so please trim it first.`,
        });
        return;
      }
      let project: string;
      try {
        project = await opt.current.getProject();
      } catch (e) {
        patch(u.id, { state: "failed", error: (e as Error).message });
        return;
      }
      if (!files.current.has(u.id)) return; // taken away while we waited
      const x = new XMLHttpRequest();
      live.current.set(u.id, x);
      patch(u.id, { state: "sending", progress: 0 });
      x.upload.onprogress = (e) => {
        if (e.lengthComputable)
          patch(u.id, { progress: e.loaded / e.total, ...(e.loaded >= e.total ? { state: "checking" } : {}) });
      };
      x.onload = () => {
        live.current.delete(u.id);
        let j: (FileView & { error?: { message: string } }) | null = null;
        try {
          j = JSON.parse(x.responseText);
        } catch {
          /* handled below */
        }
        if (x.status >= 200 && x.status < 300 && j) patch(u.id, { state: "ready", progress: 1, file: j });
        else
          patch(u.id, { state: "failed", error: j?.error?.message ?? "The upload didn't finish. Please try again." });
      };
      x.onerror = () => {
        live.current.delete(u.id);
        patch(u.id, { state: "failed", error: "The connection dropped. Please try again." });
      };
      x.open("POST", `/api/uploads?project=${project}&name=${encodeURIComponent(f.name)}`);
      x.setRequestHeader("Content-Type", "application/octet-stream");
      x.send(f);
    },
    [patch],
  );

  const add = useCallback(
    (picked: File[]) => {
      const fresh = picked.map((f): Upload => {
        const kind = f.type.startsWith("audio") || AUDIO.test(f.name) ? "audio" : "video",
          u: Upload = {
            id: Math.random().toString(36).slice(2),
            name: f.name,
            size: f.size,
            kind,
            preview: "",
            progress: 0,
            state: "waiting",
            error: null,
          };
        if (!/^(video|audio)\//.test(f.type) && !KNOWN.test(f.name))
          return {
            ...u,
            state: "failed",
            error: "This isn't a video or sound file. Try MP4, MOV, WebM, MP3, WAV or M4A.",
          };
        if (!f.size) return { ...u, state: "failed", error: "This file is empty." };
        if (f.size > opt.current.maxMb * 1048576)
          return {
            ...u,
            state: "failed",
            error: `This file is larger than ${opt.current.maxMb >= 1024 ? `${Math.round(opt.current.maxMb / 102.4) / 10} GB` : `${opt.current.maxMb} MB`}.`,
          };
        files.current.set(u.id, f);
        u.preview = URL.createObjectURL(f);
        return u;
      });
      setList((l) => {
        const room = opt.current.maxFiles - l.filter((u) => u.state !== "failed").length;
        let used = 0;
        return [
          ...l,
          ...fresh.map((u) =>
            u.state === "failed" || used++ < room
              ? u
              : { ...u, state: "failed" as const, error: `You can add up to ${opt.current.maxFiles} files at once.` },
          ),
        ];
      });
      for (const u of fresh) if (u.state === "waiting") void start(u);
    },
    [start],
  );

  const remove = useCallback((u: Upload) => {
    live.current.get(u.id)?.abort();
    live.current.delete(u.id);
    files.current.delete(u.id);
    if (u.preview) URL.revokeObjectURL(u.preview);
    if (u.file) void api(`/api/files/${u.file.id}`, { method: "DELETE" }).catch(() => {});
    setList((l) => l.filter((x) => x.id !== u.id));
  }, []);
  const clearSent = useCallback(
    () =>
      setList((l) => {
        for (const u of l)
          if (u.state === "ready") {
            files.current.delete(u.id);
            if (u.preview) URL.revokeObjectURL(u.preview);
          }
        return l.filter((u) => u.state !== "ready");
      }),
    [],
  );
  return { list, add, remove, clearSent };
}
