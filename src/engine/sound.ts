// Loudness over time, used to find pauses and to place cuts and words on the real sound.
export const HOP = 0.01;

export interface Envelope {
  db: Float32Array;
  floor: number;
  voice: number;
  gate: number;
}

/** Level in dB every 10 ms, plus what counts as quiet in this recording. */
export function envelope(pcm: Float32Array, rate = 16000): Envelope {
  const hop = Math.round(rate * HOP),
    win = hop * 2,
    n = Math.max(1, Math.floor(pcm.length / hop));
  const db = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k * hop - hop / 2),
      b = Math.min(pcm.length, a + win);
    let sum = 0;
    for (let i = a; i < b; i++) sum += pcm[i]! * pcm[i]!;
    db[k] = 10 * Math.log10(sum / Math.max(1, b - a) + 1e-10);
  }
  const sorted = Float32Array.from(db).sort();
  const at = (q: number) => sorted[Math.min(n - 1, Math.floor(q * n))]!;
  const floor = Math.max(-80, at(0.08)),
    voice = at(0.85);
  // Quiet is a third of the way up from the noise to the voice, and never closer than 6 dB to the noise.
  return { db, floor, voice, gate: Math.max(floor + 6, floor + (voice - floor) * 0.36) };
}

const clampIndex = (e: Envelope, t: number) => Math.min(e.db.length - 1, Math.max(0, Math.round(t / HOP)));

/** The quietest moment between two times. */
export function quietest(e: Envelope, a: number, b: number): number {
  let best = clampIndex(e, (a + b) / 2),
    low = Infinity;
  for (let k = clampIndex(e, a), z = clampIndex(e, b); k <= z; k++) {
    const v = (e.db[k]! + e.db[Math.max(0, k - 1)]! + e.db[Math.min(e.db.length - 1, k + 1)]!) / 3;
    if (v < low) {
      low = v;
      best = k;
    }
  }
  return best * HOP;
}

export interface Quiet {
  a: number;
  b: number;
}

/** Stretches of at least `min` seconds without voice. A click shorter than 30 ms does not end one. */
export function quietRuns(e: Envelope, min = 0.12): Quiet[] {
  const runs: Quiet[] = [];
  let start = -1,
    loud = 0;
  for (let k = 0; k <= e.db.length; k++) {
    const quiet = k < e.db.length && e.db[k]! <= e.gate;
    if (quiet) {
      if (start < 0) start = k;
      loud = 0;
      continue;
    }
    if (start < 0) continue;
    if (++loud <= 3 && k < e.db.length) continue;
    const end = k - loud + 1;
    if ((end - start) * HOP >= min) runs.push({ a: start * HOP, b: end * HOP });
    start = -1;
    loud = 0;
  }
  return runs;
}

/** Fraction of the time with sound above the gate. */
export const activity = (e: Envelope) => {
  let n = 0;
  for (const v of e.db) if (v > e.gate) n++;
  return n / e.db.length;
};
