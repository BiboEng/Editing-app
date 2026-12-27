import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Studio } from "@/components/studio";
import { env } from "@/lib/env";
import { needUser } from "@/lib/page";
import { projectView, styleViews } from "@/lib/view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Edit a video" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    u = await needUser(`/p/${id}`),
    p = await projectView(id, u.id).catch(() => null);
  if (!p) notFound();
  return (
    <Studio
      key={id}
      first={p}
      styles={styleViews()}
      signedIn
      limits={{ seconds: env.maxSeconds, mb: env.maxMb, files: env.maxFiles, signup: env.signupCredits }}
    />
  );
}
