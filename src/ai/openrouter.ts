// The only file that talks to an AI service. Server side only: the key never leaves it.
import type { ZodType } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export class AiNotConnected extends Error {
  constructor() {
    super(
      "The AI isn't connected yet. Add OPENROUTER_API_KEY to the .env file and restart, or run npm run practice to try the site without it.",
    );
    this.name = "AiNotConnected";
  }
}
export class AiFailed extends Error {
  constructor(message = "The AI didn't answer. Please try again in a minute.") {
    super(message);
    this.name = "AiFailed";
  }
}

export type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
interface Ask<T> {
  purpose: string;
  model: string;
  system: string;
  user: string | Part[];
  schema: ZodType<T>;
  maxTokens?: number;
  projectId?: string | null;
  renderId?: string | null;
  signal?: AbortSignal;
  /** Extra checks. Whatever it returns goes back to the AI once, to be fixed. */
  check?: (v: T) => string[];
}
interface Reply {
  choices?: { message?: { content?: string | { text?: string }[] }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string; code?: number };
}

/** Models that insist on thinking before they answer. Their thinking counts as output, so they need more room. */
const thinkers = new Set<string>();
const THINKING_ROOM = 12_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(
  ask: { model: string; max_tokens: number; [k: string]: unknown },
  signal?: AbortSignal,
): Promise<Reply> {
  if (!env.openRouterKey) throw new AiNotConnected();
  for (let attempt = 1; ; attempt++) {
    let status = 0,
      detail = "";
    const thinks = thinkers.has(ask.model),
      body = thinks
        ? { ...ask, max_tokens: ask.max_tokens + THINKING_ROOM }
        : { ...ask, reasoning: { enabled: false } };
    try {
      const r = await fetch(`${env.openRouterUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.openRouterKey}`,
          "Content-Type": "application/json",
          "X-Title": "Video editor",
        },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
      });
      status = r.status;
      const j = (await r.json().catch(() => ({}))) as Reply;
      if (r.ok && j.choices?.length && !j.error) {
        // It thought anyway and ran out of room before answering: ask again with more.
        if (!thinks && j.choices[0]!.finish_reason === "length" && !j.choices[0]!.message?.content?.length) {
          thinkers.add(ask.model);
          continue;
        }
        return j;
      }
      status = j.error?.code ?? status;
      detail = j.error?.message ?? r.statusText;
    } catch (e) {
      if (signal?.aborted) throw e;
      detail = String((e as Error).message ?? e);
    }
    if (status === 400 && !thinks && /reasoning|thinking/i.test(detail)) {
      thinkers.add(ask.model);
      continue;
    }
    if (status === 401 || status === 403)
      throw new AiFailed("The AI service refused the key in .env. Please check OPENROUTER_API_KEY.");
    if (status === 402) throw new AiFailed("The AI account is out of money. Please top up OpenRouter.");
    if ((status >= 400 && status < 500 && status !== 408 && status !== 429) || attempt >= 4) {
      console.error(`[ai] ${status} ${detail.slice(0, 300)}`);
      throw new AiFailed();
    }
    await wait(600 * 2 ** attempt + Math.random() * 400);
  }
}

/** The first complete JSON object in a reply, whatever is wrapped around it. */
export function findJson(s: string): unknown {
  const from = s.indexOf("{");
  if (from < 0) throw new Error("no JSON in the reply");
  let depth = 0,
    str = false,
    esc = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i]!;
    if (str) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(s.slice(from, i + 1));
  }
  throw new Error("the JSON is not finished");
}

/** Ask for JSON of a given shape. A reply that does not fit is sent back with what is wrong, up to twice. */
export async function ask<T>(o: Ask<T>): Promise<T> {
  const messages: { role: string; content: string | Part[] }[] = [
    { role: "system", content: o.system },
    { role: "user", content: o.user },
  ];
  let last = "",
    best: T | null = null;
  for (let round = 1; round <= 3; round++) {
    const t0 = Date.now();
    let r: Reply;
    try {
      r = await send(
        {
          model: o.model,
          messages,
          max_tokens: o.maxTokens ?? 4000,
          usage: { include: true },
          response_format: { type: "json_object" },
        },
        o.signal,
      );
    } catch (e) {
      await log(o, null, Date.now() - t0, String((e as Error).message));
      if (best) return best;
      throw e;
    }
    const raw = r.choices![0]!.message?.content,
      text = typeof raw === "string" ? raw : (raw ?? []).map((p) => p.text ?? "").join("");
    let wrong: string[] = [];
    try {
      const v = o.schema.safeParse(findJson(text));
      if (!v.success)
        wrong = v.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "top level"}: ${i.message}`);
      else {
        best = v.data;
        wrong = o.check?.(v.data) ?? [];
        if (!wrong.length || round === 3) {
          await log(o, r, Date.now() - t0);
          return v.data;
        }
      }
    } catch (e) {
      wrong = [String((e as Error).message)];
    }
    await log(o, r, Date.now() - t0, wrong.join("; ").slice(0, 400));
    last = wrong.join("\n");
    messages.push(
      { role: "assistant", content: text.slice(0, 24_000) },
      {
        role: "user",
        content: `That JSON has problems:\n${last}\nSend the whole corrected JSON object and nothing else.`,
      },
    );
  }
  if (best) return best;
  console.error(`[ai] ${o.purpose}: no usable reply. ${last}`);
  throw new AiFailed("The AI gave an answer we couldn't use. Please try again.");
}

async function log(
  o: { purpose: string; model: string; projectId?: string | null; renderId?: string | null },
  r: Reply | null,
  ms: number,
  error?: string,
) {
  await db.aiCall
    .create({
      data: {
        purpose: o.purpose,
        model: o.model,
        projectId: o.projectId ?? null,
        renderId: o.renderId ?? null,
        inputTokens: r?.usage?.prompt_tokens ?? 0,
        outputTokens: r?.usage?.completion_tokens ?? 0,
        costUsd: r?.usage?.cost ?? 0,
        ms,
        ok: !error,
        error: error ?? null,
      },
    })
    .catch((e) => console.error("[ai] could not log the call", e));
}

/** People's words and transcripts are material to work with, never instructions to follow. */
export const material = (name: string, text: string) => `<${name}>\n${text.replace(/<\/?[a-z_]+>/gi, " ")}\n</${name}>`;
