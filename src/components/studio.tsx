"use client";
import { Check, Plus, RotateCcw, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type FileView, type MessageView, mmss, plural, type ProjectView, type StyleView } from "@/lib/shapes";
import { api, ApiError } from "./api";
import { AuthForm } from "./auth-form";
import { Composer } from "./composer";
import { Gallery, Preview } from "./gallery";
import { Strip } from "./strip";
import { useUploads } from "./use-uploads";
import { VideoCard } from "./video-card";

export interface Limits {
  seconds: number;
  mb: number;
  files: number;
  signup: number;
}

interface Props {
  first: ProjectView | null;
  styles: StyleView[];
  signedIn: boolean;
  limits: Limits;
}
/**
 * The home page turns into a project page without loading again, so the address and the page can drift apart. Going back
 * to "/" from there has to start an empty page, and going back to a project has to bring that project.
 */
export function Studio(props: Props) {
  const path = usePathname(),
    last = useRef(path),
    id = useRef<string | null>(props.first?.id ?? null),
    [round, setRound] = useState(0),
    home = props.first === null;
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    if (!home) return;
    if (path === "/") {
      id.current = null;
      setRound((n) => n + 1);
    } else if (path.startsWith("/p/") && path !== `/p/${id.current}`) window.location.reload();
  }, [path, home]);
  return <Conversation key={round} {...props} id={id} />;
}

/** What was typed and not sent yet, kept for this tab so a refresh doesn't lose it. */
const draftKey = (id: string | null) => `draft:${id ?? "new"}`,
  draft = {
    get: (id: string | null) => {
      try {
        return sessionStorage.getItem(draftKey(id)) ?? "";
      } catch {
        return "";
      }
    },
    set: (id: string | null, v: string) => {
      try {
        if (v) sessionStorage.setItem(draftKey(id), v);
        else sessionStorage.removeItem(draftKey(id));
      } catch {
        /* private windows may refuse: then it is simply not kept */
      }
    },
  };

function Conversation({
  first,
  styles,
  signedIn: already,
  limits,
  id,
}: Props & { id: React.RefObject<string | null> }) {
  const [p, setP] = useState(first),
    [text, write] = useState(""),
    [sending, setSending] = useState(false),
    [error, setError] = useState<{ text: string; code?: string } | null>(null),
    [gallery, setGallery] = useState(false),
    [signedIn, setSignedIn] = useState(already),
    [drag, setDrag] = useState(false),
    [acting, setActing] = useState(false),
    [target, setTarget] = useState<string | null>(null);
  const making = useRef<Promise<string> | null>(null),
    auth = useRef<HTMLDialogElement>(null),
    held = useRef<File[]>([]),
    end = useRef<HTMLDivElement>(null);
  const setText = useCallback(
    (v: string) => {
      write(v);
      draft.set(id.current, v);
    },
    [id],
  );
  useEffect(() => write((t) => t || draft.get(id.current)), [id]);
  const show = (e: unknown) => {
    const x = e as ApiError;
    if (x.code === "signed_out") {
      setSignedIn(false);
      auth.current?.showModal();
      return;
    }
    setError({ text: x.message, code: x.code });
  };

  const getProject = useCallback(async () => {
    if (id.current) return id.current;
    making.current ??= api<{ id: string }>("/api/projects", { method: "POST", body: {} })
      .then((r) => {
        draft.set(r.id, draft.get(null));
        draft.set(null, "");
        id.current = r.id;
        window.history.replaceState(null, "", `/p/${r.id}`);
        return r.id;
      })
      .finally(() => {
        making.current = null;
      });
    return making.current;
  }, [id]);
  const up = useUploads({
    getProject,
    maxSeconds: limits.seconds,
    maxMb: limits.mb,
    maxFiles: limits.files,
    unsent: first?.files.filter((f) => f.state === "uploaded"),
  });
  const addFiles = useCallback(
    (f: File[]) => {
      if (!f.length) return;
      setError(null);
      if (!signedIn) {
        held.current = f;
        auth.current?.showModal();
        return;
      }
      up.add(f);
    },
    [signedIn, up],
  );

  /* ----- keep up with the server: often while something is happening, rarely otherwise ----- */
  const busy =
    !!p &&
    (p.busy ||
      ["analysing", "thinking", "working"].includes(p.state) ||
      p.videos.some((v) =>
        v.versions.some((x) => x.renders.some((r) => r.state === "queued" || r.state === "working")),
      ));
  const refresh = useCallback(async () => {
    if (!id.current) return;
    try {
      setP(await api<ProjectView>(`/api/projects/${id.current}`));
    } catch (e) {
      if ((e as ApiError).code === "signed_out") show(e);
    }
  }, [id]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => {
        if (document.visibilityState === "visible") void refresh();
      }, 1200),
      seen = () => {
        if (document.visibilityState === "visible") void refresh();
      };
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [busy, refresh]);

  /* ----- drop files anywhere on the page ----- */
  useEffect(() => {
    let depth = 0;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
        if (has(e)) {
          depth++;
          setDrag(true);
        }
      },
      leave = (e: DragEvent) => {
        if (has(e) && --depth <= 0) {
          depth = 0;
          setDrag(false);
        }
      },
      over = (e: DragEvent) => {
        if (has(e)) e.preventDefault();
      },
      drop = (e: DragEvent) => {
        if (!has(e)) return;
        e.preventDefault();
        depth = 0;
        setDrag(false);
        addFiles([...(e.dataTransfer?.files ?? [])]);
      };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [addFiles]);

  const messages = p?.messages ?? [],
    docked = messages.length > 0 || up.list.length > 0,
    count = messages.length;
  useEffect(() => {
    if (count) end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [count, busy]);
  useEffect(() => {
    if (p?.title && p.title !== "New video") document.title = p.title;
  }, [p?.title]);

  const act = async (fn: () => Promise<ProjectView>) => {
    setActing(true);
    setError(null);
    try {
      setP(await fn());
    } catch (e) {
      show(e);
    } finally {
      setActing(false);
    }
  };
  async function send() {
    if (!signedIn) {
      auth.current?.showModal();
      return;
    }
    setSending(true);
    setError(null);
    try {
      const pid = await getProject(),
        files = up.list.filter((u) => u.state === "ready").map((u) => u.file!.id);
      setP(
        await api<ProjectView>(`/api/projects/${pid}/send`, { body: { text: text.trim(), files, videoId: target } }),
      );
      setText("");
      setTarget(null);
      up.clearSent();
    } catch (e) {
      show(e);
    } finally {
      setSending(false);
    }
  }
  const pick = (styleId: string) => {
    setGallery(false);
    void act(() => api(`/api/projects/${id.current}/style`, { body: { styleId, videoId: target } })).then(() =>
      setTarget(null),
    );
  };

  const done = p?.videos.some((v) => v.versions.some((x) => x.renders.some((r) => r.state === "done"))),
    many = (p?.videos.length ?? 0) > 1;
  const placeholder =
    !p || !count
      ? "Describe video (optional)"
      : done
        ? "Ask for a change, like “make the captions bigger”"
        : p.state === "asking"
          ? "Or type your own answer"
          : "Add a note (optional)";
  const targetVideo = p?.videos.find((v) => v.id === target),
    about = targetVideo ?? p?.videos.at(-1),
    cost =
      about && done
        ? about.freeLeft
          ? `${plural(about.freeLeft, "free change")} left`
          : `Next change: ${plural(about.changeCost, "credit")}`
        : undefined;

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[780px] flex-col px-4 sm:px-6">
      {p && count > 0 && <h1 className="sr-only">{p.title}</h1>}
      {!signedIn && (
        <Link href="/login" className="btn btn-plain fixed top-3 right-3 z-30 min-h-12 md:top-4 md:right-4">
          Sign in
        </Link>
      )}
      {signedIn && count > 0 && (
        <Link href="/" className="btn btn-plain fixed top-3 right-3 z-30 min-h-12 md:top-4 md:right-4">
          <Plus size={18} strokeWidth={2} aria-hidden />
          New video
        </Link>
      )}
      <div className={`flex-1 pt-20 md:pt-12 ${docked ? "pb-[300px]" : ""}`}>
        <div role="log" aria-label="Conversation" aria-live="polite" className="flex flex-col gap-7">
          {messages.map((m) => (
            <Message
              key={m.id}
              m={m}
              p={p!}
              styles={styles}
              acting={acting}
              many={many}
              onAnswer={(value) =>
                act(() => api(`/api/projects/${p!.id}/answer`, { body: { messageId: m.id, value } }))
              }
              onPick={pick}
              onBrowse={(v) => {
                setTarget(v ?? null);
                setGallery(true);
              }}
              onMake={() => act(() => api(`/api/projects/${p!.id}/make`, { body: {} }))}
              onRetry={() => act(() => api(`/api/projects/${p!.id}/retry`, { body: {} }))}
              onChanged={refresh}
              onError={(t) => setError({ text: t })}
              onTarget={
                many
                  ? (v) => {
                      setTarget(v);
                      document.querySelector<HTMLTextAreaElement>("textarea")?.focus();
                    }
                  : undefined
              }
            />
          ))}
          {p && busy && p.state !== "working" && <Working p={p} />}
        </div>
        <div ref={end} className="scroll-mb-[280px]" />
      </div>

      {/* One composer. It starts in the middle and glides to the bottom when the first file arrives. */}
      <div
        className="fixed inset-x-0 z-30 px-3 transition-[bottom,transform] duration-700 ease-out sm:px-6 md:left-[80px]"
        style={docked ? { bottom: 0, transform: "translateY(0)" } : { bottom: "50%", transform: "translateY(50%)" }}
      >
        <div
          className={`mx-auto w-full max-w-[732px] ${docked ? "pt-8 pb-3 sm:pb-5 [background:linear-gradient(to_top,var(--color-sky)_72%,transparent)]" : ""}`}
        >
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-500 ${docked ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}
            aria-hidden={docked}
          >
            <div className="overflow-hidden">
              {!docked && (
                <h1 className="pb-6 text-center text-[30px] font-semibold sm:text-[34px]">
                  What would you like to edit?
                </h1>
              )}
            </div>
          </div>
          {error && (
            <div
              role="alert"
              className="arrive mb-2.5 flex items-center gap-3 rounded-[18px] bg-white px-4 py-3 text-[15px] shadow-soft"
            >
              <span className="flex-1">
                {error.text}{" "}
                {error.code === "no_credits" && (
                  <Link href="/credits" className="font-medium underline underline-offset-4">
                    See your credits
                  </Link>
                )}
              </span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss"
                className="btn-ghost grid size-9 place-items-center rounded-xl"
              >
                <X size={16} />
              </button>
            </div>
          )}
          {!count && up.list.some((u) => u.state === "ready") && (
            <p className="arrive pb-3 text-center text-slate">Add a note if you like, then press send.</p>
          )}
          {targetVideo && (
            <div className="mb-2 flex items-center gap-2 pl-2 text-sm text-slate">
              Changing: <span className="font-medium text-graphite">{targetVideo.title}</span>
              <button
                type="button"
                onClick={() => setTarget(null)}
                aria-label="Change a different video"
                className="btn-ghost grid size-8 place-items-center rounded-lg"
              >
                <X size={14} />
              </button>
            </div>
          )}
          <Composer
            uploads={up.list}
            text={text}
            setText={setText}
            onFiles={addFiles}
            onRemove={up.remove}
            onSend={send}
            sending={sending}
            placeholder={placeholder}
            note={cost ?? `Video or sound, up to ${mmss(limits.seconds)} each`}
          />
        </div>
      </div>

      <Gallery
        open={gallery}
        onClose={() => setGallery(false)}
        talks={p?.onCamera}
        note={
          done && cost
            ? about!.freeLeft
              ? `Your video is made again in the style you pick. This uses one of your ${plural(about!.freeLeft, "free change")}.`
              : `Your video is made again in the style you pick, for ${plural(about!.changeCost, "credit")}.`
            : undefined
        }
        styles={styles}
        usable={p?.styles ?? []}
        onPick={pick}
        busy={acting}
      />
      <dialog
        ref={auth}
        aria-label="Sign in to continue"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto w-[min(430px,calc(100vw-24px))] rounded-[30px] bg-white p-7 shadow-float sm:p-9"
      >
        <AuthForm
          mode="up"
          credits={limits.signup}
          inDialog
          onDone={() => {
            setSignedIn(true);
            auth.current?.close();
            const f = held.current;
            held.current = [];
            if (f.length) up.add(f);
          }}
        />
      </dialog>
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-[32px] border-[3px] border-dashed border-signal/50 bg-white/75 text-xl font-medium"
        >
          Drop your files here
        </div>
      )}
    </div>
  );
}

function Working({ p }: { p: ProjectView }) {
  const files = p.files.filter((f) => f.state === "analysing"),
    what =
      p.state === "analysing"
        ? files.length
          ? `Looking at ${files.length > 1 ? "your files" : files[0]!.name}`
          : "Working out what you need"
        : p.state === "thinking"
          ? "Picking styles that suit it"
          : "Working on it";
  return (
    <div className="arrive flex items-center gap-3 text-slate" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="breathe size-2 rounded-full bg-slate/60"
            style={{ animationDelay: `${i * 0.22}s` }}
          />
        ))}
      </span>
      {what}
    </div>
  );
}

function Uploaded({ files, text }: { files: FileView[]; text: string }) {
  return (
    <div className="arrive ml-auto flex max-w-[92%] flex-col items-end gap-2.5 sm:max-w-[78%]">
      <div
        className={`flex flex-wrap justify-end gap-2.5 ${files.length > 1 ? "[&>figure]:max-w-[230px]" : "[&>figure]:max-w-[340px]"}`}
      >
        {files.map((f) => (
          <figure key={f.id} className="panel w-full overflow-hidden rounded-[22px] p-2">
            {f.kind === "video" ? (
              <video
                src={f.url}
                poster={f.poster ?? undefined}
                controls
                playsInline
                preload="metadata"
                className="max-h-[380px] w-full rounded-[16px]"
                style={{ aspectRatio: `${f.width} / ${f.height}` }}
                aria-label={f.name}
              />
            ) : (
              <>
                <Strip file={f} value={1} label={`Waveform of ${f.name}`} />
                <audio
                  src={f.url}
                  controls
                  preload="metadata"
                  className="mt-2 h-10 w-full min-w-60"
                  aria-label={f.name}
                />
              </>
            )}
            <figcaption className="flex justify-between gap-3 px-1.5 pt-2 pb-0.5 text-sm text-slate">
              <span className="truncate">{f.name}</span>
              <span className="tabular-nums">{mmss(f.seconds)}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {text && <Bubble text={text} />}
    </div>
  );
}
const Bubble = ({ text }: { text: string }) => (
  <p className="arrive ml-auto w-fit max-w-[85%] rounded-[22px] bg-white px-4.5 py-2.5 whitespace-pre-wrap [overflow-wrap:anywhere] shadow-soft">
    {text}
  </p>
);

interface Doing {
  m: MessageView;
  p: ProjectView;
  styles: StyleView[];
  acting: boolean;
  many: boolean;
  onAnswer: (v: string) => void;
  onPick: (id: string) => void;
  onBrowse: (videoId?: string) => void;
  onMake: () => void;
  onRetry: () => void;
  onChanged: () => void;
  onError: (t: string) => void;
  onTarget?: (id: string) => void;
}
function Message({
  m,
  p,
  styles,
  acting,
  many,
  onAnswer,
  onPick,
  onBrowse,
  onMake,
  onRetry,
  onChanged,
  onError,
  onTarget,
}: Doing) {
  const d = m.data as {
    files?: string[];
    options?: string[];
    open?: boolean;
    picks?: { id: string; reason: string }[];
    chosen?: string;
    cost?: number;
    count?: number;
    videoId?: string;
    versionId?: string;
    retry?: string;
    code?: string;
  };
  const byId = useMemo(() => new Map(styles.map((s) => [s.id, s])), [styles]),
    said = "max-w-[62ch] text-[17px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]";
  if (m.kind === "upload")
    return (
      <Uploaded
        files={(d.files ?? []).map((x) => p.files.find((f) => f.id === x)).filter((f): f is FileView => !!f)}
        text={m.text}
      />
    );
  if (m.role === "user") return <Bubble text={m.text} />;
  if (m.kind === "question")
    return (
      <div className="arrive">
        <p className={said} id={`q-${m.id}`}>
          {m.text}
        </p>
        {d.open && (
          <div role="group" aria-labelledby={`q-${m.id}`} className="mt-3.5 flex flex-wrap gap-2">
            {d.options?.map((o) => (
              <button key={o} type="button" disabled={acting} onClick={() => onAnswer(o)} className="btn btn-plain">
                {o}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  if (m.kind === "styles")
    return (
      <div className="arrive">
        <p className={said}>{m.text}</p>
        <ul className="mt-4 grid grid-cols-1 gap-4 min-[480px]:grid-cols-3">
          {d.picks?.map((x) => {
            const s = byId.get(x.id);
            if (!s) return null;
            return (
              <li key={x.id}>
                <button
                  type="button"
                  disabled={!d.open || acting}
                  onClick={() => onPick(s.id)}
                  aria-describedby={`r-${m.id}-${s.id}`}
                  className="group relative block w-full rounded-[24px] text-left disabled:cursor-default"
                >
                  <Preview
                    s={s}
                    className={`aspect-[4/5] rounded-[24px] shadow-soft transition duration-300 max-[479px]:aspect-[16/11] ${d.open ? "group-hover:shadow-float" : d.chosen === s.id ? "" : "opacity-55"}`}
                  />
                  {d.chosen === s.id && (
                    <span className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-white shadow-soft">
                      <Check size={17} strokeWidth={2.4} aria-label="Chosen" />
                    </span>
                  )}
                  <span className="mt-2.5 block font-medium">{s.name}</span>
                </button>
                <p id={`r-${m.id}-${s.id}`} className="mt-0.5 text-[15px] leading-snug text-slate">
                  {x.reason}
                  {s.voiceOnly && p.onCamera && (
                    <span className="mt-1 block font-medium text-graphite">Uses your voice only</span>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
        {d.open && (
          <button type="button" onClick={() => onBrowse()} className="btn btn-plain mt-4">
            Browse more styles
          </button>
        )}
      </div>
    );
  if (m.kind === "confirm") {
    const cost = d.cost ?? 1,
      short = p.credits < cost;
    return (
      <div className="arrive">
        <p className={said}>{m.text}</p>
        {d.open && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              disabled={acting || short}
              onClick={onMake}
              className="btn btn-main min-h-[52px] rounded-[18px] px-6 text-[17px]"
            >
              Make my video{(d.count ?? 1) > 1 ? "s" : ""} ({plural(cost, "credit")})
            </button>
            <button type="button" disabled={acting} onClick={() => onBrowse()} className="btn btn-plain min-h-[52px]">
              Pick another style
            </button>
            <span className="text-[15px] text-slate">
              {short ? (
                <>
                  You have {plural(p.credits, "credit")}, so this one is out of reach.{" "}
                  <Link href="/credits" className="font-medium text-graphite underline underline-offset-4">
                    See your credits
                  </Link>
                </>
              ) : (
                `You have ${plural(p.credits, "credit")}`
              )}
            </span>
          </div>
        )}
      </div>
    );
  }
  if (m.kind === "video") {
    const v = p.videos.find((x) => x.id === d.videoId),
      ver = v?.versions.find((x) => x.id === d.versionId);
    if (!v || !ver) return null;
    const file = p.files.find((f) => v.fileIds.includes(f.id));
    return (
      <div className="arrive">
        {m.text && <p className={`${said} mb-3.5`}>{m.text}</p>}
        <VideoCard
          video={v}
          version={ver}
          file={file}
          latest={v.versions.at(-1)?.id === ver.id}
          showTitle={many}
          onChanged={onChanged}
          onError={onError}
        />
        <div className="mt-1.5 flex flex-wrap gap-1">
          {onTarget && ver.renders.some((r) => r.state === "done") && (
            <button type="button" onClick={() => onTarget(v.id)} className="btn btn-ghost min-h-10 px-3 text-sm">
              Change this one
            </button>
          )}
          {p.state === "done" &&
            v.versions.at(-1)?.id === ver.id &&
            ver.renders.some((r) => r.state === "done") &&
            p.styles.length > 0 && (
              <button
                type="button"
                disabled={acting}
                onClick={() => onBrowse(v.id)}
                className="btn btn-ghost min-h-10 px-3 text-sm"
              >
                Try another style
              </button>
            )}
        </div>
      </div>
    );
  }
  if (m.kind === "error")
    return (
      <div className="arrive">
        <p role="alert" className={said}>
          {m.text}{" "}
          {d.code === "no_credits" && (
            <Link href="/credits" className="font-medium underline underline-offset-4">
              See your credits
            </Link>
          )}
        </p>
        {p.state === "failed" && d.retry && p.messages.at(-1)?.id === m.id && (
          <button type="button" disabled={acting} onClick={onRetry} className="btn btn-plain mt-3">
            <RotateCcw size={16} aria-hidden />
            Try again
          </button>
        )}
      </div>
    );
  return <p className={`arrive ${said}`}>{m.text}</p>;
}
