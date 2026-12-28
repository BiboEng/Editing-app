"use client";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { StyleView } from "@/lib/shapes";

const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A looping sample made with the real template. It plays while it is on screen. */
export function Preview({ s, className = "" }: { s: StyleView; className?: string }) {
  const v = useRef<HTMLVideoElement>(null),
    [broken, setBroken] = useState(false),
    wide = s.aspect === "16:9",
    fit = `absolute inset-0 size-full ${wide ? "object-contain" : "object-cover"}`;
  useEffect(() => {
    const el = v.current;
    if (!el || still()) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <span className={`relative block overflow-hidden bg-line/70 ${className}`}>
      {/* A wide sample keeps its whole picture. A blurred copy fills the rest of the tile. */}
      {wide && s.poster && !broken && (
        <img
          src={s.poster}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full scale-125 object-cover blur-xl"
        />
      )}
      {s.preview ? (
        <video
          ref={v}
          src={s.preview}
          poster={s.poster ?? undefined}
          muted
          loop
          playsInline
          preload="none"
          tabIndex={-1}
          aria-hidden
          className={`${fit} bg-transparent`}
        />
      ) : s.poster && !broken ? (
        <img src={s.poster} alt="" loading="lazy" onError={() => setBroken(true)} className={fit} />
      ) : (
        <span className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-slate">
          Preview on its way
        </span>
      )}
    </span>
  );
}

const GROUPS = ["All", "On camera", "Podcast", "Faceless", "YouTube"],
  NEEDS: Record<string, string> = {
    talking: "someone talking to the camera",
    audio: "a voice recording",
    screen: "a screen recording or other footage",
  };
export function Gallery({
  open,
  onClose,
  styles,
  usable,
  onPick,
  busy,
  talks,
  note,
}: {
  open: boolean;
  /** There is a video, so it matters whether a style shows it. */
  talks?: boolean;
  /** What picking a style will do, when that costs something. */
  note?: string;
  onClose: () => void;
  styles: StyleView[];
  usable: string[];
  onPick: (id: string) => void;
  busy: boolean;
}) {
  const d = useRef<HTMLDialogElement>(null),
    [group, setGroup] = useState("All");
  useEffect(() => {
    const x = d.current;
    if (!x) return;
    if (open && !x.open) x.showModal();
    if (!open && x.open) x.close();
  }, [open]);
  const shown = useMemo(() => styles.filter((s) => group === "All" || s.group === group), [styles, group]);
  return (
    <dialog
      ref={d}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-labelledby="gallery-title"
      className="m-auto h-[min(860px,calc(100dvh-24px))] w-[min(1080px,calc(100vw-24px))] max-w-none overflow-hidden rounded-[32px] bg-white p-0 shadow-float"
    >
      {open && (
        <div className="flex h-full flex-col">
          <header className="flex items-start gap-4 px-6 pt-6 pb-4 sm:px-8">
            <div className="flex-1">
              <h2 id="gallery-title" className="text-[24px] font-semibold">
                All {styles.length} styles
              </h2>
              {note && <p className="mt-1 text-[15px] text-slate">{note}</p>}
              <div role="group" aria-label="Kind of style" className="mt-3 flex flex-wrap gap-1.5">
                {GROUPS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={group === g}
                    onClick={() => setGroup(g)}
                    className={`min-h-10 rounded-full px-4 text-[15px] transition-colors ${group === g ? "bg-wash font-medium" : "text-slate hover:bg-mist"}`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="btn-ghost grid size-11 shrink-0 place-items-center rounded-2xl"
            >
              <X size={21} strokeWidth={1.8} />
            </button>
          </header>
          <ul className="grid flex-1 auto-rows-min grid-cols-2 gap-x-4 gap-y-7 overflow-y-auto px-6 pb-8 sm:grid-cols-3 sm:px-8 lg:grid-cols-4">
            {shown.map((s) => {
              const ok = !s.comingSoon && usable.includes(s.id);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!ok || busy}
                    onClick={() => onPick(s.id)}
                    aria-describedby={`g-${s.id}`}
                    className="group block w-full rounded-[22px] text-left disabled:cursor-not-allowed"
                  >
                    <Preview
                      s={s}
                      className={`aspect-[4/5] rounded-[22px] transition duration-300 ${ok ? "group-hover:shadow-float" : "opacity-45 grayscale"}`}
                    />
                    <span className="mt-2.5 block font-medium leading-snug">{s.name}</span>
                  </button>
                  <p id={`g-${s.id}`} className="mt-0.5 text-sm leading-snug text-slate">
                    {s.comingSoon
                      ? `Coming soon. ${s.comingSoon}`
                      : ok
                        ? s.about
                        : `Needs ${s.inputs.map((i) => NEEDS[i]).join(" or ")}.`}
                    {ok && talks && s.voiceOnly && (
                      <span className="mt-1 block font-medium text-graphite">Voice only: you won&apos;t be seen</span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </dialog>
  );
}
