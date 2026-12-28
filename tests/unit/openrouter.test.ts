import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";

const reply = (content: string | null, finish_reason: string) =>
    new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason }] })),
  calls: { max_tokens: number; reasoning?: { enabled: boolean } }[] = [];
async function run(model: string, answers: Response[]) {
  calls.length = 0;
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  vi.stubGlobal("fetch", async (_: string, o: { body: string }) => {
    calls.push(JSON.parse(o.body));
    return answers.shift()!;
  });
  const { ask } = await import("@/ai/openrouter");
  return ask({ purpose: "test", model, system: "", user: "", maxTokens: 100, schema: z.object({ ok: z.boolean() }) });
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("asks for an answer without thinking", async () => {
  expect(await run("a", [reply('{"ok":true}', "stop")])).toEqual({ ok: true });
  expect(calls).toMatchObject([{ max_tokens: 100, reasoning: { enabled: false } }]);
});
test("gives a model that thinks anyway more room", async () => {
  expect(await run("b", [reply(null, "length"), reply('{"ok":true}', "stop")])).toEqual({ ok: true });
  expect(calls[1]!.max_tokens).toBeGreaterThan(1000);
  expect(calls[1]!.reasoning).toBeUndefined();
});
test("copes with a model that refuses to stop thinking", async () => {
  const no = new Response(JSON.stringify({ error: { code: 400, message: "Reasoning is mandatory" } }), { status: 400 });
  expect(await run("c", [no, reply('{"ok":true}', "stop")])).toEqual({ ok: true });
  expect(calls).toHaveLength(2);
});
