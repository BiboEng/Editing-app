// Speech to words with times, on this machine. NVIDIA Parakeet TDT 0.6b v3 (CC-BY-4.0), 25 European languages.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type RunOptions, readPcm } from "./ff";
import { ort, session } from "./onnx";
import { MODELS } from "./paths";
import { type Envelope, envelope, quietRuns } from "./sound";

export interface TimedWord {
  text: string;
  s: number;
  e: number;
  p: number;
}
export interface Transcript {
  words: TimedWord[];
  confidence: number;
  envelope: Envelope;
  seconds: number;
}

const FRAME = 0.08,
  BLANK = 8192,
  DURATIONS = 5,
  MAX_PER_FRAME = 10;
let vocab: string[] | null = null;
const loadVocab = () =>
  (vocab ??= readFileSync(join(MODELS, "parakeet/vocab.txt"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(0, l.lastIndexOf(" "))));

const argmax = (a: Float32Array, from: number, to: number) => {
  let k = from;
  for (let i = from + 1; i < to; i++) if (a[i]! > a[k]!) k = i;
  return k;
};
const prob = (a: Float32Array, k: number, to: number) => {
  let sum = 0;
  const top = a[k]!;
  for (let i = 0; i < to; i++) sum += Math.exp(a[i]! - top);
  return 1 / sum;
};

interface Token {
  id: number;
  t: number;
  d: number;
  p: number;
}

async function decode(pcm: Float32Array): Promise<Token[]> {
  const mel = await session("parakeet/nemo128.onnx", { threads: 2 }),
    enc = await session("parakeet/encoder.int8.onnx"),
    dec = await session("parakeet/decoder_joint.int8.onnx", { threads: 1 });
  const m = await mel.run({
    waveforms: new ort.Tensor("float32", pcm, [1, pcm.length]),
    waveforms_lens: new ort.Tensor("int64", BigInt64Array.from([BigInt(pcm.length)]), [1]),
  });
  const e = await enc.run({ audio_signal: m.features!, length: m.features_lens! });
  const out = e.outputs!,
    [, dim, frames] = out.dims as [number, number, number],
    data = out.data as Float32Array;
  let h = new ort.Tensor("float32", new Float32Array(2 * 640), [2, 1, 640]),
    c = new ort.Tensor("float32", new Float32Array(2 * 640), [2, 1, 640]);
  const tokens: Token[] = [];
  let last = BLANK,
    t = 0,
    here = 0;
  while (t < frames) {
    const slice = new Float32Array(dim);
    for (let d = 0; d < dim; d++) slice[d] = data[d * frames + t]!;
    const r = await dec.run({
      encoder_outputs: new ort.Tensor("float32", slice, [1, dim, 1]),
      targets: new ort.Tensor("int32", Int32Array.from([last]), [1, 1]),
      target_length: new ort.Tensor("int32", Int32Array.from([1]), [1]),
      input_states_1: h,
      input_states_2: c,
    });
    const logits = r.outputs!.data as Float32Array,
      id = argmax(logits, 0, BLANK + 1);
    let skip = argmax(logits, BLANK + 1, BLANK + 1 + DURATIONS) - BLANK - 1;
    if (id !== BLANK) {
      tokens.push({ id, t, d: skip, p: prob(logits, id, BLANK + 1) });
      last = id;
      h = r.output_states_1 as typeof h;
      c = r.output_states_2 as typeof c;
      here++;
    }
    if (id === BLANK && skip === 0) skip = 1;
    if (skip === 0 && here >= MAX_PER_FRAME) skip = 1;
    if (skip) here = 0;
    t += skip;
  }
  return tokens;
}

/** Join word pieces into words, then move each edge onto the sound it belongs to. */
function toWords(tokens: Token[], env: Envelope, seconds: number): TimedWord[] {
  const v = loadVocab(),
    words: (TimedWord & { n: number })[] = [];
  for (const k of tokens) {
    const piece = v[k.id] ?? "",
      s = k.t * FRAME,
      e = (k.t + Math.max(1, k.d)) * FRAME,
      w = words.at(-1),
      bare = piece.replace(/^▁/, "");
    if (!bare || /^<.*>$/.test(piece)) continue;
    if (piece.startsWith("▁") && !/^[.,!?;:%'’]+$/.test(bare)) words.push({ text: bare, s, e, p: k.p, n: 1 });
    else if (w) {
      w.text += bare;
      if (!/^[.,!?;:]+$/.test(bare)) w.e = e;
      w.p = (w.p * w.n + k.p) / (w.n + 1);
      w.n++;
    } else words.push({ text: bare, s, e, p: k.p, n: 1 });
  }
  const quiet = quietRuns(env, 0.14),
    out: TimedWord[] = [];
  words.forEach((w, i) => {
    const prev = out.at(-1),
      limit = words[i + 1]?.s ?? seconds;
    let { s, e } = w;
    // The recogniser runs early after a pause: a word cannot start while it is quiet, so it starts when the voice does.
    const before = quiet.find((q) => q.a <= s + 0.03 && q.b > s);
    if (before && before.b - s < 0.5 && before.b < Math.max(e, limit) + 0.12) s = before.b - 0.02;
    // And it ends where the voice stops, not where the next pause ends.
    const after = quiet.find((q) => q.a > s + 0.07 && q.a < Math.max(e, s + 0.1) + 0.3);
    if (after && (after.a < e || limit - e > 0.05)) e = Math.min(after.a + 0.03, Math.max(limit, after.a));
    if (prev && s < prev.e) {
      prev.e = Math.max(prev.s + 0.04, Math.min(prev.e, Math.max(s, prev.s + 0.05)));
      s = Math.max(s, prev.e);
    }
    out.push({
      text: w.text,
      s: +s.toFixed(3),
      e: +Math.min(seconds, Math.max(e, s + 0.06)).toFixed(3),
      p: +w.p.toFixed(3),
    });
  });
  return relax(split(out));
}

/** The recogniser glues small words to digits: "a37C" is "a 37C". Names such as CO2 and L-24 stay whole. */
function split(words: TimedWord[]): TimedWord[] {
  return words.flatMap((w) => {
    const m =
      /^(a|an|and|the|of|for|to|in|is|at|about|with|or|by|from|over|under|on|than|just|only|like|around|every|next|last|first|all)([$€£]?\d.*)$/i.exec(
        w.text,
      );
    if (!m) return [w];
    const cut = +(w.s + (w.e - w.s) * Math.min(0.4, m[1]!.length / w.text.length)).toFixed(3);
    return [
      { ...w, text: m[1]!, e: cut },
      { ...w, text: m[2]!, s: cut },
    ];
  });
}

/** When a late start squeezes the words after it, share the time out by length instead of flashing them past. */
function relax(words: TimedWord[]): TimedWord[] {
  const NEED = 0.11;
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i + 1]!.s - words[i]!.s >= NEED) continue;
    let j = i + 1;
    while (j < words.length - 1 && words[j + 1]!.s - words[i]!.s < NEED * (j - i + 1) && j - i < 5) j++;
    const from = words[i]!.s,
      to = j < words.length - 1 ? words[j + 1]!.s : words[j]!.e,
      group = words.slice(i, j + 1),
      size = group.map((w) => 2 + w.text.length),
      all = size.reduce((a, b) => a + b, 0);
    if (to - from < 0.05 * group.length) continue;
    let t = from;
    group.forEach((w, k) => {
      w.s = +t.toFixed(3);
      t += ((to - from) * size[k]!) / all;
      w.e = +Math.min(t, k === group.length - 1 ? Math.max(w.e, w.s + 0.05) : t).toFixed(3);
    });
    i = j - 1;
  }
  return words;
}

export async function transcribe(file: string, o: RunOptions = {}): Promise<Transcript> {
  const pcm = await readPcm(file, 16000, o),
    seconds = pcm.length / 16000,
    env = envelope(pcm);
  if (seconds < 0.3 || env.voice < -62) return { words: [], confidence: 0, envelope: env, seconds };
  const tokens = await decode(pcm),
    words = toWords(tokens, env, seconds);
  return {
    words,
    confidence: tokens.length ? tokens.reduce((n, t) => n + t.p, 0) / tokens.length : 0,
    envelope: env,
    seconds,
  };
}
