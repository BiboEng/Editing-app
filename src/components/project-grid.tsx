"use client";
import { Film, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { mmss, plural, type ProjectCard } from "@/lib/shapes";
import { api } from "./api";

const STATE: Record<string, string> = {
  working: "Being made",
  analysing: "Looking at the files",
  thinking: "In progress",
  asking: "Waiting for your answer",
  styles: "Waiting for a style",
  ready: "Ready to make",
  failed: "Needs another try",
};
const when = (iso: string) =>
  new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  }).format(new Date(iso));

export function ProjectGrid({ first }: { first: ProjectCard[] }) {
  const [list, setList] = useState(first),
    [gone, setGone] = useState<ProjectCard | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    d = useRef<HTMLDialogElement>(null);
  const remove = async () => {
    if (!gone) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/projects/${gone.id}`, { method: "DELETE" });
      setList((l) => l.filter((x) => x.id !== gone.id));
      d.current?.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3">
        {list.map((p) => (
          <li key={p.id} className="group relative">
            <Link href={`/p/${p.id}`} className="block rounded-[24px]">
              <span className="grid aspect-[4/5] place-items-center overflow-hidden rounded-[24px] bg-white shadow-soft transition-shadow duration-300 group-hover:shadow-float">
                {p.poster ? (
                  <img src={p.poster} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  <Film size={30} strokeWidth={1.5} className="text-slate/60" aria-hidden />
                )}
              </span>
              <span className="mt-2.5 block truncate pr-10 font-medium">{p.title}</span>
              <span className="block text-sm text-slate" suppressHydrationWarning>
                {STATE[p.state] ?? `${mmss(p.seconds)}${p.videos > 1 ? `, ${plural(p.videos, "video")}` : ""}`},{" "}
                {when(p.updatedAt)}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setGone(p);
                setError("");
                d.current?.showModal();
              }}
              aria-label={`Delete ${p.title}`}
              className="btn-ghost absolute right-0 bottom-1 grid size-10 place-items-center rounded-xl"
            >
              <Trash2 size={17} strokeWidth={1.8} />
            </button>
          </li>
        ))}
      </ul>
      {!list.length && (
        <p className="text-slate">
          All cleared.{" "}
          <Link href="/" className="font-medium text-graphite underline underline-offset-4">
            Edit a new video
          </Link>
        </p>
      )}
      <dialog
        ref={d}
        aria-labelledby="del-t"
        className="m-auto w-[min(420px,calc(100vw-24px))] rounded-[28px] bg-white p-7 shadow-float"
      >
        <h2 id="del-t" className="text-xl font-semibold">
          Delete this project?
        </h2>
        <p className="mt-2 text-slate">
          “{gone?.title}”, its uploads and its finished videos will be removed for good.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-alarm">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => d.current?.close()} className="btn btn-plain">
            Keep it
          </button>
          <button type="button" disabled={busy} onClick={remove} className="btn bg-alarm text-white hover:bg-[#96291f]">
            {busy ? "Deleting" : "Delete"}
          </button>
        </div>
      </dialog>
    </>
  );
}
