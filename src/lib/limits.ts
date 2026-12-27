// How often one person may do one thing. Kept in memory: enough for one server. With several, swap in Redis here.
const seen = new Map<string, number[]>();
const RULES = {
  upload: [40, 600],
  send: [30, 300],
  make: [20, 3600],
  create: [40, 600],
  read: [600, 60],
  misc: [120, 60],
} as const;

export class SlowDown extends Error {
  constructor(readonly seconds: number) {
    super(
      `That was a lot in a short time. Please wait ${seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`} and try again.`,
    );
    this.name = "SlowDown";
  }
}

export function limit(what: keyof typeof RULES, who: string) {
  if (process.env.RATE_LIMITS === "off") return;
  const [max, window] = RULES[what],
    now = Date.now(),
    key = `${what}:${who}`,
    hits = (seen.get(key) ?? []).filter((t) => now - t < window * 1000);
  if (hits.length >= max) throw new SlowDown(Math.max(1, Math.ceil((hits[0]! + window * 1000 - now) / 1000)));
  hits.push(now);
  seen.set(key, hits);
  if (seen.size > 5000) for (const [k, v] of seen) if (!v.length || now - v.at(-1)! > 3_600_000) seen.delete(k);
}
