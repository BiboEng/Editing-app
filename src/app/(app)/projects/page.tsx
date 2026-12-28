import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/page";
import { ProjectGrid } from "@/components/project-grid";
import { needUser } from "@/lib/page";
import { projectCards } from "@/lib/view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Past projects" };
export default async function Projects() {
  const u = await needUser("/projects"),
    list = await projectCards(u.id);
  return (
    <Page title="Past projects" intro={list.length ? "Open one to download it again or ask for a change." : undefined}>
      {list.length ? (
        <>
          <Link href="/" className="btn btn-main mb-7">
            New video
          </Link>
          <ProjectGrid first={list} />
        </>
      ) : (
        <div className="panel grid place-items-center gap-4 px-6 py-16 text-center">
          <p className="max-w-[40ch] text-slate">Nothing here yet. Your videos are kept here once you have made one.</p>
          <Link href="/" className="btn btn-main">
            Edit a video
          </Link>
        </div>
      )}
    </Page>
  );
}
