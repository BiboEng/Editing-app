// Shared by the API routes: who is asking, and errors people can read.
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { MediaRejected } from "@/engine/probe";
import { auth } from "./auth";
import { NotEnoughCredits } from "./credits";
import { Problem } from "./http-errors";
import { limit, SlowDown } from "./limits";

export { Problem };
export const notFound = () => new Problem(404, "We couldn't find that.", "not_found");

export async function currentUser() {
  return (await auth.api.getSession({ headers: await headers() }))?.user ?? null;
}

type Ctx<P> = { params: Promise<P> };
/** Wrap a route: signs the person in, limits the rate, and turns every error into a short JSON message. */
export function route<P = Record<string, never>>(
  what: Parameters<typeof limit>[0],
  fn: (req: Request, o: { userId: string; params: P }) => Promise<unknown>,
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      // Only pages of this site may change things.
      if (req.method !== "GET") {
        const from = req.headers.get("origin"),
          host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
        if (from && host && new URL(from).host !== host)
          throw new Problem(403, "This request came from another site.", "origin");
      }
      const user = await currentUser();
      if (!user) throw new Problem(401, "Please sign in first.", "signed_out");
      limit(what, user.id);
      const r = await fn(req, { userId: user.id, params: await ctx.params });
      return r instanceof Response ? r : NextResponse.json(r ?? { ok: true });
    } catch (e) {
      return failure(e);
    }
  };
}

export function failure(e: unknown) {
  const say = (status: number, code: string, message: string, more: object = {}) =>
    NextResponse.json({ error: { code, message, ...more } }, { status });
  if (e instanceof Problem) return say(e.status, e.code, e.message);
  if (e instanceof MediaRejected) return say(422, e.code, e.message);
  if (e instanceof NotEnoughCredits) return say(402, "no_credits", e.message, { need: e.need, have: e.have });
  if (e instanceof SlowDown)
    return NextResponse.json(
      { error: { code: "slow_down", message: e.message } },
      { status: 429, headers: { "Retry-After": String(e.seconds) } },
    );
  if (e instanceof ZodError) return say(400, "bad_request", "Something in that request was missing or not right.");
  console.error("[api]", e);
  return say(500, "server", "Something went wrong on our side. Please try again.");
}
