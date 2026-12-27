import { describe, expect, it } from "vitest";
import { srt } from "@/lib/captions";

const say = (text: string, from = 0.3) => {
  let t = from;
  return text.split(" ").map((w) => {
    const s = t,
      e = t + 0.12 + w.length * 0.04;
    t = e + (/[.?!]$/.test(w) ? 0.5 : 0.05);
    return { text: w, s, e };
  });
};
describe("the captions file", () => {
  it("is numbered, in order, never overlaps and keeps every word", () => {
    const words = say(
        "I leave my phone in the kitchen. I drink water before coffee, and then I write down one line about the day that just went by. It takes five minutes.",
      ),
      out = srt(words, words.at(-1)!.e + 0.4),
      blocks = out.trim().split("\n\n"),
      at = (x: string) => {
        const [h, m, s] = x.replace(",", ".").split(":").map(Number);
        return h! * 3600 + m! * 60 + s!;
      };
    let end = 0;
    blocks.forEach((b, i) => {
      const [n, time, ...text] = b.split("\n"),
        [a, z] = time!.split(" --> ").map((x) => at(x));
      expect(Number(n)).toBe(i + 1);
      expect(time).toMatch(/^\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}$/);
      expect(a!).toBeGreaterThanOrEqual(end);
      expect(z!).toBeGreaterThan(a!);
      end = z!;
      expect(text.length).toBeLessThanOrEqual(2);
      for (const r of text) expect(r.length).toBeLessThanOrEqual(48);
    });
    expect(blocks.map((b) => b.split("\n").slice(2).join(" ")).join(" ")).toBe(words.map((w) => w.text).join(" "));
  });
  it("copes with hours and with a single word", () => {
    expect(srt([{ text: "Hi", s: 3725.5, e: 3725.8 }], 3727)).toBe("1\n01:02:05,500 --> 01:02:06,300\nHi\n");
    expect(srt([], 1)).toBe("");
  });
});
