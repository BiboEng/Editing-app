import type { Metadata } from "next";
import { AccountForm } from "@/components/account-form";
import { Page } from "@/components/page";
import { needUser } from "@/lib/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Account" };
export default async function Account() {
  const u = await needUser("/account");
  return (
    <Page title="Account">
      <AccountForm name={u.name} email={u.email} />
    </Page>
  );
}
