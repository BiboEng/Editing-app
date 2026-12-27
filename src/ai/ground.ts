// Keeps plans honest: numbers on screen must have been said or written by the person.
const UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  half: 0.5,
  once: 1,
  twice: 2,
  double: 2,
  triple: 3,
  dozen: 12,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
};
const BIG: Record<string, number> = { hundred: 100, thousand: 1000, million: 1e6, billion: 1e9 };

/** Every number a text contains, written or spelled. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>(),
    words = text
      .toLowerCase()
      .replace(/(\d),(?=\d{3})/g, "$1")
      .replace(/[-–]/g, " ")
      .split(/[^a-z0-9.%$€£]+/)
      .filter(Boolean);
  let run = 0,
    total = 0,
    on = false;
  const flush = () => {
    if (on) out.add(total + run);
    run = total = 0;
    on = false;
  };
  for (const w of words) {
    const d = /(\d+(?:\.\d+)?)([kmb])?/.exec(w);
    if (d) {
      flush();
      const v = Number(d[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[d[2] ?? ""] ?? 1);
      out.add(v);
      out.add(Number(d[1]));
      run = v;
      on = true;
      continue;
    }
    if (w in UNITS) {
      const v = UNITS[w]!;
      out.add(v);
      if (on && run % 10 === 0 && run >= 20 && v < 10) run += v;
      else {
        if (on && run < 100 && v >= 10) out.add(run * 100 + v);
        run = on && run >= 100 ? run + v : v;
      }
      on = true;
      continue;
    }
    if (w in BIG) {
      const b = BIG[w]!;
      if (b === 100) run = (run || 1) * 100;
      else {
        total += (run || 1) * b;
        run = 0;
      }
      on = true;
      out.add(total + run);
      continue;
    }
    if (w !== "and") flush();
  }
  flush();
  return out;
}

/** Numbers in `shown` that are not in `said`. Small counting numbers are let through: a list of three may be called three. */
export function inventedNumbers(shown: string, said: Set<number>, free = 3): number[] {
  return [...numbersIn(shown)].filter(
    (n) =>
      !said.has(n) &&
      !(Number.isInteger(n) && n <= free) &&
      ![...said].some(
        (s) =>
          Math.abs(s - n) < 1e-6 ||
          (s >= 1000 && Math.abs(s / 1000 - n) < 1e-6) ||
          (s >= 1e6 && Math.abs(s / 1e6 - n) < 1e-6),
      ),
  );
}
export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
