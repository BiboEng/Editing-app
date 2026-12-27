import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth-page";
import { env } from "@/lib/env";
import { currentUser } from "@/lib/http";

export const metadata: Metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams,
    to = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await currentUser()) redirect(to);
  return <AuthPage mode="in" credits={env.signupCredits} next={to} />;
}
