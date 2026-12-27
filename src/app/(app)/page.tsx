import { Studio } from "@/components/studio";
import { env } from "@/lib/env";
import { currentUser } from "@/lib/http";
import { styleViews } from "@/lib/view";

export const dynamic = "force-dynamic";
export default async function Page() {
  return (
    <Studio
      key="new"
      first={null}
      styles={styleViews()}
      signedIn={!!(await currentUser())}
      limits={{ seconds: env.maxSeconds, mb: env.maxMb, files: env.maxFiles, signup: env.signupCredits }}
    />
  );
}
