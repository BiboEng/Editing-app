import type { Metadata } from "next";
import { Page } from "@/components/page";
import { SettingsForm } from "@/components/settings-form";
import { db } from "@/lib/db";
import { needUser } from "@/lib/page";
import type { Shape } from "@/lib/shapes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Settings" };
export default async function Settings() {
  const u = await needUser("/settings"),
    s = await db.settings.findUnique({ where: { userId: u.id } });
  return (
    <Page title="Settings" intro="Used for new videos. You can still ask for something different in the chat.">
      <SettingsForm
        first={{
          accent: s?.accent ?? null,
          defaultShape: (s?.defaultShape as Shape | null) ?? null,
          captionSize: s?.captionSize ?? 1,
        }}
      />
      <p className="mt-8 max-w-[62ch] text-sm leading-relaxed text-slate">
        Speech recognition by{" "}
        <a className="underline underline-offset-3" href="https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3">
          NVIDIA Parakeet TDT 0.6B v3
        </a>
        , used under{" "}
        <a className="underline underline-offset-3" href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0
        </a>{" "}
        and converted to run on this machine. The styles follow{" "}
        <a className="underline underline-offset-3" href="https://github.com/ryansimmpson/reels-edit">
          reels-edit
        </a>{" "}
        (MIT).
      </p>
    </Page>
  );
}
