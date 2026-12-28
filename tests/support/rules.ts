// A stand-in for the AI, for tests and `npm run practice` only. It follows simple rules instead of understanding anything, so it can drive every
// style and every step of the site without a key. `npm start` never uses it.
type G = Record<string, unknown>;
interface W {
  i: number;
  t: string;
}
const STOP = new Set(
  "a an the and or but so of to in on at for from with by is are was were be been am i you we they he she it this that these those my your our their its as if then than just very really about into over out up down not no do does did have has had will would can could should there here what when where who how which because".split(
    " ",
  ),
);
const bare = (s: string) => s.replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, "");
const ICON: [RegExp, string][] = [
  [/phone|call/i, "phone"],
  [/mail|message/i, "mail"],
  [/time|hour|minute|day|week/i, "clock"],
  [/money|price|cost|\$/i, "money"],
  [/video|film/i, "video"],
  [/instagram/i, "logo:instagram"],
  [/youtube/i, "logo:youtube"],
  [/tiktok/i, "logo:tiktok"],
  [/science|chip/i, "science"],
  [/mission|space|rocket/i, "rocket"],
  [/hardware|payload|machine/i, "hardware"],
  [/bread|bake|dough/i, "bread"],
  [/water/i, "water"],
  [/heat|oven|fire/i, "fire"],
  [/shop|store/i, "store"],
];
const iconFor = (s: string) => ICON.find(([r]) => r.test(s))?.[1] ?? null;

const sentences = (ws: W[]) => {
  const out: W[][] = [[]];
  ws.forEach((w, k) => {
    out.at(-1)!.push(w);
    if (/[.?!]$/.test(w.t) && k < ws.length - 1) out.push([]);
  });
  return out.filter((s) => s.length);
};
/** Runs of words between small ones: the nearest thing to "what is named here" without understanding it. */
function phrases(s: W[]) {
  const out: { text: string; at: number }[] = [];
  let cur: W[] = [];
  const flush = () => {
    if (cur.length) out.push({ text: cur.map((w) => bare(w.t)).join(" "), at: cur[0]!.i });
    cur = [];
  };
  for (const w of s) {
    const b = bare(w.t);
    if (!b || STOP.has(b.toLowerCase())) {
      flush();
      continue;
    }
    cur.push(w);
    if (cur.length >= 3 || /[,.;:?!]$/.test(w.t)) flush();
  }
  flush();
  return out.filter((p) => p.text.length > 2);
}

function graphicFor(type: string, s: W[], n: number): G | null {
  const p = phrases(s),
    at = p[0]?.at ?? s[0]!.i,
    items = p.slice(0, 4).map((x) => ({ text: x.text, icon: iconFor(x.text), at: x.at })),
    line = s
      .map((w) => w.t)
      .join(" ")
      .replace(/[.,]$/, "");
  const num = s.map((w) => ({ m: /^([$€£]?)(\d[\d,]*(?:\.\d+)?)(%|[A-Z]?)[.,]?$/.exec(w.t), i: w.i })).find((x) => x.m);
  switch (type) {
    case "number":
      return num
        ? {
            type,
            value: Number(num.m![2]!.replace(/,/g, "")),
            prefix: num.m![1] || null,
            suffix: num.m![3] || null,
            label: p.find((x) => !/\d/.test(x.text))?.text ?? "in all",
            at: num.i,
          }
        : null;
    case "list":
      return items.length ? { type, title: null, items: items.map((x) => ({ ...x, icon: null })) } : null;
    case "steps":
      return items.length > 1
        ? { type, items: items.map((x, k) => ({ ...x, icon: x.icon ?? ["search", "tool", "check", "gift"][k] })) }
        : null;
    case "icons":
      return items.length
        ? { type, items: items.map((x, k) => ({ ...x, icon: x.icon ?? ["star", "zap", "heart", "box"][k] })) }
        : null;
    case "compare":
      return items.length > 1
        ? {
            type,
            left: { title: items[0]!.text, lines: items[2] ? [items[2].text] : [], at: items[0]!.at },
            right: { title: items[1]!.text, lines: items[3] ? [items[3].text] : [], at: items[1]!.at },
          }
        : null;
    case "chat": {
      const h = Math.ceil(s.length / 2),
        a = s.slice(0, h),
        b = s.slice(h);
      return b.length
        ? {
            type,
            name: null,
            messages: [
              { side: "left", text: a.map((w) => w.t).join(" "), at: a[0]!.i },
              { side: "right", text: b.map((w) => w.t).join(" "), at: b[0]!.i },
            ],
          }
        : null;
    }
    case "window":
      return items.length
        ? {
            type,
            app: (["app", "browser", "notes", "terminal"] as const)[n % 4],
            title: items[0]!.text,
            lines: items,
            button: null,
          }
        : null;
    case "phone":
      return items.length
        ? {
            type,
            notes: items.slice(0, 3).map((x) => ({ app: "Notes", title: x.text, text: null, icon: x.icon, at: x.at })),
          }
        : null;
    case "quote":
      return { type, text: line.slice(0, 148), at };
    case "word":
      return p[0]
        ? {
            type,
            text: [...p]
              .sort((a, b) => b.text.length - a.text.length)[0]!
              .text.split(" ")
              .slice(0, 2)
              .join(" "),
            at,
          }
        : null;
    default:
      return null; // charts need real figures, clips need a real file
  }
}

export interface StyleInfo {
  scenes: { kind: string; graphics: string[]; needs: boolean; lead: boolean; key: boolean }[];
  burns: boolean;
  music: string;
  variants: string[];
}
/** Read what a style allows out of the prompt, the way the real AI would. */
export function readStyle(system: string): StyleInfo {
  const scenes = [...system.matchAll(/^- "([\w-]+)": (.*)$/gm)].map((m) => ({
    kind: m[1]!,
    graphics:
      /Graphics: ([^.(]*)/
        .exec(m[2]!)?.[1]
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean) ?? [],
    needs: /one is needed/.test(m[2]!),
    lead: / lead = /.test(m[2]!),
    key: / key = /.test(m[2]!),
  }));
  return {
    scenes,
    burns: /"change":"burn" puts/.test(system),
    music: /normally uses music "([\w-]+)"/.exec(system)?.[1] ?? "none",
    variants: [...(/"variant" picks a look: (.*)/.exec(system)?.[1] ?? "").matchAll(/([\w-]+) \(/g)].map((m) => m[1]!),
  };
}

export function rulePlan(
  words: W[],
  st: StyleInfo,
  o: { clips?: { id: string; seconds: number }[]; seed?: number; maxWords?: number } = {},
) {
  const all = sentences(words.slice(0, o.maxWords ?? 400)),
    scenes: G[] = [],
    seed = o.seed ?? 0;
  let k = 0,
    clip = 0,
    lastType = "";
  for (const s of all)
    for (let from = 0; from < s.length; from += 11) {
      const part = s.slice(from, s.length - from - 11 < 4 ? s.length : from + 11),
        sc = st.scenes[(k + seed) % st.scenes.length]!,
        p = phrases(part),
        best = [...p].sort((a, b) => b.text.length - a.text.length)[0];
      let g: G | null = null;
      const order = sc.graphics.map((_, q) => sc.graphics[(k * 3 + q + seed) % sc.graphics.length]!),
        num = part.some((w) => /\d/.test(w.t));
      if (num && sc.graphics.includes("number")) order.unshift("number");
      for (const t of order) {
        if (t === lastType) continue;
        if (t === "clip" && o.clips?.length) {
          const c = o.clips[clip++ % o.clips.length]!;
          g = { type: "clip", asset: c.id, start: Math.max(0, Math.min(c.seconds - 4, clip * 2)), caption: null };
        } else g = graphicFor(t, part, k);
        if (g) break;
      }
      if (g) lastType = g.type as string;
      const key = best?.text.split(" ").slice(0, 2).join(" ") ?? null;
      scenes.push({
        kind: sc.kind,
        at: part[0]!.i,
        lead:
          sc.lead && best
            ? part
                .filter((w) => w.i < best.at)
                .slice(-3)
                .map((w) => w.t.replace(/[.,]$/, ""))
                .join(" ") || null
            : null,
        key: sc.key || !g ? key : null,
        graphic: g,
        change: st.burns && k > 0 && k % 4 === 2 ? "burn" : null,
      });
      k++;
      if (from + 11 >= s.length - 4) break;
    }
  const last = Math.min(words.length, o.maxWords ?? 400) - 1,
    end = all.at(-1)!.at(-1)!.i;
  return {
    title: phrases(words)[0]?.text ?? "My video",
    keep: [[words[0]!.i, Math.max(end, words[last]!.i)]],
    pace: "tight",
    scenes,
    keywords: words
      .filter((w) => bare(w.t).length > 6)
      .map((w) => w.i)
      .filter((_, i) => i % 2 === 0),
    fixes: [],
    captions: true,
    music: st.music,
    sounds: true,
    accent: null,
    variant: st.variants[seed % Math.max(1, st.variants.length)] ?? null,
  };
}
export const readWords = (user: string): W[] =>
  [...(/<transcript>([\s\S]*?)<\/transcript>/.exec(user)?.[1] ?? "").matchAll(/(?:^|\s)(\d+):(\S+)/g)].map((m) => ({
    i: Number(m[1]),
    t: m[2]!,
  }));
export const readClips = (user: string) =>
  [...user.matchAll(/asset "([^"]+)": (\d+)s/g)].map((m) => ({ id: m[1]!, seconds: Number(m[2]) }));
