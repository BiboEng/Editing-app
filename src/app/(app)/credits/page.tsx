import type { Metadata } from "next";
import { Page } from "@/components/page";
import { balance } from "@/lib/credits";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { needUser } from "@/lib/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Credits" };
const NAME: Record<string, string> = { grant: "Added", hold: "Video", charge: "Finished", return: "Returned" };
export default async function Credits() {
  const u = await needUser("/credits"),
    [have, rows] = await Promise.all([
      balance(u.id),
      db.creditEntry.findMany({
        where: { userId: u.id, kind: { not: "charge" } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);
  return (
    <Page title="Credits">
      <section className="panel flex flex-wrap items-center justify-between gap-6 p-7 sm:p-8">
        <div>
          <p className="text-[56px] leading-none font-semibold tracking-[-0.04em] tabular-nums">{have}</p>
          <p className="mt-2 text-slate">{have === 1 ? "credit" : "credits"} left</p>
        </div>
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <button type="button" disabled className="btn btn-main">
            Buy credits
          </button>
          <span className="text-sm text-slate">Coming soon</span>
        </div>
      </section>
      <section className="mt-6 grid gap-x-8 gap-y-3 px-1 text-[15px] text-slate sm:grid-cols-2">
        <p>One credit covers one minute of upload, rounded up.</p>
        <p>The first {env.freeChanges} changes to a video are free. After that each one costs a credit.</p>
        <p>Extra shapes of the same video are free.</p>
        <p>If a video fails, its credits come straight back.</p>
      </section>
      <h2 className="mt-10 text-lg font-semibold">History</h2>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex items-baseline gap-4 py-3.5">
            <span className="w-20 shrink-0 text-sm text-slate">{NAME[r.kind] ?? r.kind}</span>
            <span className="min-w-0 flex-1 truncate">{r.note}</span>
            <time dateTime={r.createdAt.toISOString()} className="hidden text-sm text-slate sm:block">
              {new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(r.createdAt)}
            </time>
            <span className="w-12 text-right font-medium tabular-nums">
              {r.amount > 0 ? "+" : ""}
              {r.amount}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
