"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { footNav, mainNav, type NavItem } from "@/config/nav";

const isOn = (i: NavItem, path: string) =>
  i.href === "/" ? path === "/" || path.startsWith("/p/") : !!i.href && path.startsWith(i.href);

function Row({ item, path, wide, onGo }: { item: NavItem; path: string; wide?: boolean; onGo?: () => void }) {
  const Icon = item.icon,
    on = isOn(item, path),
    hide = wide
      ? ""
      : "opacity-0 -translate-x-1 group-hover/bar:opacity-100 group-hover/bar:translate-x-0 group-focus-within/bar:opacity-100 group-focus-within/bar:translate-x-0 transition duration-200";
  const body = (
    <>
      <Icon size={21} strokeWidth={1.8} className="shrink-0" aria-hidden />
      <span className={`flex-1 truncate text-[15px] ${hide}`}>{item.label}</span>
      {item.soon && <span className={`shrink-0 text-xs text-slate ${hide}`}>Coming soon</span>}
    </>
  );
  const cls = "flex h-12 w-full items-center gap-3.5 rounded-[18px] px-[13px] text-left whitespace-nowrap";
  if (item.soon || !item.href)
    return (
      <li>
        <span className={`${cls} cursor-default text-graphite/40`} aria-disabled="true">
          {body}
        </span>
      </li>
    );
  return (
    <li>
      <Link
        href={item.href}
        onClick={onGo}
        aria-current={on ? "page" : undefined}
        className={`${cls} transition-colors duration-150 ${on ? "bg-wash/80 font-medium text-graphite" : "text-slate hover:bg-graphite/5 hover:text-graphite"}`}
      >
        {body}
      </Link>
    </li>
  );
}

/** A slim floating bar that widens on hover or keyboard focus. On phones it is a menu. */
export function Sidebar() {
  const path = usePathname(),
    [open, setOpen] = useState(false),
    sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const list = (wide: boolean) => (
    <>
      <ul className="flex flex-col gap-1">
        {mainNav.map((i) => (
          <Row key={i.id} item={i} path={path} wide={wide} onGo={() => setOpen(false)} />
        ))}
      </ul>
      <ul className="mt-auto flex flex-col gap-1">
        {footNav.map((i) => (
          <Row key={i.id} item={i} path={path} wide={wide} onGo={() => setOpen(false)} />
        ))}
      </ul>
    </>
  );
  return (
    <>
      <nav
        aria-label="Main"
        className="group/bar fixed top-4 bottom-4 left-4 z-40 hidden w-[64px] flex-col overflow-hidden rounded-[28px] bg-white/90 p-2 shadow-float transition-[width] duration-300 ease-out hover:w-[248px] focus-within:w-[248px] md:flex"
      >
        {list(false)}
      </nav>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        className="btn-plain fixed top-3 left-3 z-40 grid size-12 place-items-center rounded-2xl shadow-soft md:hidden"
      >
        <Menu size={22} strokeWidth={1.8} />
      </button>
      <dialog
        ref={sheet}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        aria-label="Menu"
        className="m-0 h-dvh max-h-none w-[min(300px,86vw)] max-w-none bg-transparent p-3"
      >
        <nav aria-label="Main" className="flex h-full flex-col rounded-[28px] bg-white p-3 shadow-float">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="btn-ghost mb-2 grid size-11 place-items-center self-end rounded-2xl"
          >
            <X size={21} strokeWidth={1.8} />
          </button>
          {list(true)}
        </nav>
      </dialog>
    </>
  );
}
