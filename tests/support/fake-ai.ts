// Speaks OpenRouter's language on a local port, for tests and `npm run practice`:  npx tsx tests/support/fake-ai.ts [port]
// Words that change how it behaves, put in the description or request: FAKE_DOWN (always fails), FAKE_BADJSON (first reply is broken).
import { createServer } from "node:http";
import { readClips, readStyle, readWords, rulePlan } from "./rules";

const port = Number(process.argv[2] ?? process.env.FAKE_AI_PORT ?? 4010),
  broken = new Set<string>();
const text = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => p.text ?? "").join("\n") : "";

function reply(system: string, user: string): unknown {
  if (/You look at frames/.test(system))
    return {
      kind: /<speech>\s*none/.test(user) ? "screen" : "talking",
      summary: "A person speaks to the camera in front of a printed wall. There is free space on the left.",
      private: false,
    };
  if (/friendly assistant/.test(system)) {
    const said = /<person>([\s\S]*?)<\/person>/.exec(user)?.[1] ?? "",
      room = Number(/at most (\d)/.exec(system)?.[1] ?? 3),
      known: Record<string, string | null> = {
        platform: /tiktok|youtube|instagram|linkedin/i.exec(said)?.[0] ?? null,
        goal: /(teach|sell|explain|announce)\w*/i.exec(said)?.[0] ?? null,
        cut: null,
        add: /caption|music/i.exec(said)?.[0] ?? null,
        keep: null,
        combine: /one video|join|combine/i.test(said) ? "one" : /separate/i.test(said) ? "separate" : null,
      };
    const qs = [
      { topic: "platform", text: "Where will you post this?", options: ["TikTok or Reels", "YouTube", "My website"] },
      {
        topic: "goal",
        text: "What should people do after watching?",
        options: ["Learn something", "Get in touch", "Just enjoy it"],
      },
      {
        topic: "cut",
        text: "How much should I shorten it?",
        options: ["Only the pauses", "Keep the best parts", "Leave it as it is"],
      },
      {
        topic: "add",
        text: "What should I add?",
        options: ["Words on screen", "Words and music", "Everything that helps"],
      },
    ];
    return {
      title: "Practice video",
      notice: "This is a practice reply. The real AI would say here what it noticed in your file.",
      known,
      questions: qs.filter((q) => !known[q.topic]).slice(0, Math.min(room, 3)),
    };
  }
  if (/You pick editing styles/.test(system)) {
    const ids = [...user.matchAll(/^([\w-]+) \(/gm)].map((m) => m[1]!);
    return {
      picks: ids
        .slice(0, 3)
        .map((id) => ({ id, reason: "A practice suggestion. The real AI would say why this one suits you." })),
    };
  }
  if (/Nobody speaks in this footage/.test(system))
    return {
      lines: [
        "This is the whole thing in action.",
        "Every step happens on one screen.",
        "It starts with a single click.",
        "Then the result shows up.",
        "That is all there is to it.",
      ],
    };
  if (/You change an existing edit plan/.test(system)) {
    const req = /<request>([\s\S]*?)<\/request>/.exec(user)?.[1]?.trim() ?? "",
      plan = JSON.parse(/Current plan:\n(\{.*\})/.exec(user)![1]!) as {
        captions: { size: number };
        scenes: { key: string | null }[];
      };
    const no = { action: "answer", reply: "You're welcome.", style: null, ops: [] },
      yes = (r: string, ops: unknown[]) => ({ action: "change", reply: r, style: null, ops });
    if (/square|vertical|wide/i.test(req))
      return { ...no, reply: "Use the Vertical, Square and Wide buttons under the video. They're free." };
    if (/bigger/i.test(req))
      return yes("Made the words on screen bigger.", [
        { op: "set", path: "captions.size", value: Math.min(1.8, +(plan.captions.size * 1.3).toFixed(2)) },
      ]);
    if (/no music|without music/i.test(req))
      return yes("Took the music out.", [{ op: "set", path: "music.bed", value: "none" }]);
    if (/green/i.test(req))
      return yes("Changed the highlight colour to green.", [{ op: "set", path: "look.accent", value: "#1f9d55" }]);
    if (/top/i.test(req))
      return yes("Moved the words to the top.", [{ op: "set", path: "captions.place", value: "top" }]);
    const style = /style:([\w-]+)/.exec(req)?.[1];
    if (style) return { action: "restyle", reply: "Switched to a different style.", style, ops: [] };
    return no;
  }
  if (/You are a video editor/.test(system))
    return rulePlan(readWords(user), readStyle(system), { clips: readClips(user) });
  return {};
}

createServer((req, res) => {
  let body = "";
  req.on("data", (d) => {
    body += d;
  });
  req.on("end", () => {
    const send = (code: number, v: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(v));
    };
    try {
      const b = JSON.parse(body) as { model: string; messages: { role: string; content: unknown }[] },
        system = text(b.messages[0]?.content),
        user = text(b.messages[1]?.content);
      if (/FAKE_PLAN_DOWN/.test(user) && /You are a video editor/.test(system))
        return send(503, { error: { message: "down for a test", code: 503 } });
      if (/FAKE_DOWN/.test(user) && !/You look at frames/.test(system))
        return send(503, { error: { message: "down for a test", code: 503 } });
      const key = system.slice(0, 60) + user.slice(0, 200);
      let out = JSON.stringify(reply(system, user));
      if (/FAKE_BADJSON/.test(user) && !broken.has(key)) {
        broken.add(key);
        out = out.slice(0, out.length / 2);
      }
      const inn = Math.round((system.length + user.length) / 4),
        outn = Math.round(out.length / 4);
      setTimeout(
        () =>
          send(200, {
            id: "fake",
            model: b.model,
            choices: [{ message: { role: "assistant", content: out }, finish_reason: "stop" }],
            usage: { prompt_tokens: inn, completion_tokens: outn, cost: (inn * 0.1 + outn * 0.5) / 1e6 },
          }),
        150,
      );
    } catch (e) {
      send(500, { error: { message: String(e) } });
    }
  });
}).listen(port, "127.0.0.1", () => console.log(`[fake-ai] listening on ${port}`));
