import { redirect } from "next/navigation";
import { currentUser } from "./http";

/** For pages that need an account. */
export async function needUser(path: string) {
  const u = await currentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(path)}`);
  return u;
}
