import type { Metadata } from "next";
import { Page } from "@/components/page";
import { SettingsForm } from "@/components/settings-form";
import { db } from "@/lib/db";
import { needUser } from "@/lib/page";
import type { Shape } from "@/lib/shapes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };
export default async function Settings() {
  const u = await needUser("/settings"), s = await db.settings.findUnique({ where: { userId: u.id } });
  return <Page title="Settings" intro="Used for new videos. You can still ask for something different in the chat."><SettingsForm first={{ accent: s?.accent ?? null, defaultShape: (s?.defaultShape as Shape | null) ?? null, captionSize: s?.captionSize ?? 1 }} /></Page>;
}
