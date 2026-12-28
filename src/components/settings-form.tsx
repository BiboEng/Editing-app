"use client";
import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { type Shape, SHAPES } from "@/lib/shapes";
import { api } from "./api";

interface S {
  accent: string | null;
  defaultShape: Shape | null;
  captionSize: number;
}
const COLOURS = [
    ["#e8501f", "Orange"],
    ["#2f6fe0", "Blue"],
    ["#1f9d55", "Green"],
    ["#d63a6a", "Pink"],
    ["#7a4fd6", "Violet"],
    ["#e0a91f", "Yellow"],
  ] as const,
  SIZES = [
    [0.85, "Smaller"],
    [1, "Normal"],
    [1.25, "Bigger"],
  ] as const;

export function SettingsForm({ first }: { first: S }) {
  const [s, setS] = useState(first),
    [note, setNote] = useState(""),
    t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const change = async (p: Partial<S>) => {
    const next = { ...s, ...p },
      old = s;
    setS(next);
    clearTimeout(t.current);
    try {
      await api("/api/settings", { method: "PUT", body: next });
      setNote("Saved");
      t.current = setTimeout(() => setNote(""), 1800);
    } catch (e) {
      setS(old);
      setNote((e as Error).message);
    }
  };
  const opt = (on: boolean) =>
    `btn ${on ? "bg-wash font-medium shadow-[inset_0_0_0_1.5px_var(--color-signal)]" : "btn-plain"}`;
  return (
    <div className="panel relative flex flex-col gap-9 p-7 sm:p-8">
      <fieldset>
        <legend className="font-medium">Colour for highlights</legend>
        <p className="mb-3 text-sm text-slate">Key words, ticks and buttons in your videos.</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={!s.accent}
            onClick={() => change({ accent: null })}
            className={opt(!s.accent)}
          >
            Each style&apos;s own
          </button>
          {COLOURS.map(([c, n]) => (
            <button
              key={c}
              type="button"
              aria-label={n}
              aria-pressed={s.accent === c}
              onClick={() => change({ accent: c })}
              className="grid size-11 place-items-center rounded-full text-white shadow-soft"
              style={{ background: c }}
            >
              {s.accent === c && <Check size={19} strokeWidth={2.8} aria-hidden />}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-medium">Shape to start with</legend>
        <p className="mb-3 text-sm text-slate">When you don&apos;t say where the video is going.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!s.defaultShape}
            onClick={() => change({ defaultShape: null })}
            className={opt(!s.defaultShape)}
          >
            Let the style decide
          </button>
          {SHAPES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={s.defaultShape === x.id}
              onClick={() => change({ defaultShape: x.id })}
              className={opt(s.defaultShape === x.id)}
            >
              {x.name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 font-medium">Size of words on screen</legend>
        <div className="flex flex-wrap gap-2">
          {SIZES.map(([v, n]) => (
            <button
              key={v}
              type="button"
              aria-pressed={s.captionSize === v}
              onClick={() => change({ captionSize: v })}
              className={opt(s.captionSize === v)}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <p role="status" className="absolute top-7 right-8 max-w-[50%] text-right text-sm text-slate">
        {note}
      </p>
    </div>
  );
}
