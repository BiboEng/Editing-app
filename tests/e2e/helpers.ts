import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const TALK = "tests/media/talk.mp4",
  VOICE = "tests/media/fable.mp3",
  SCREEN = "tests/media/screen.mp4";
/** Test files that are quick to make and pointless to keep. */
export function made(
  name:
    | "too-long.mp4"
    | "two-minutes.mp3"
    | "two-minutes.mp4"
    | "four-k.mp4"
    | "silent.mp3"
    | "tiny.mp4"
    | "starlight-soundtrack.mp4"
    | "broken.mp4"
    | "notes.txt",
) {
  const f = `.tmp/media/${name}`;
  mkdirSync(".tmp/media", { recursive: true });
  if (existsSync(f)) return f;
  const ff = (a: string[]) => {
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...a, f]);
    if (r.status !== 0) throw new Error(String(r.stderr));
  };
  if (name === "too-long.mp4")
    ff([
      "-f",
      "lavfi",
      "-i",
      "testsrc2=s=320x240:r=10:d=125",
      "-f",
      "lavfi",
      "-i",
      "sine=d=125",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-shortest",
    ]);
  else if (name === "two-minutes.mp3") ff(["-stream_loop", "20", "-i", VOICE, "-t", "118", "-c:a", "libmp3lame"]);
  else if (name === "two-minutes.mp4") ff(["-stream_loop", "10", "-i", TALK, "-t", "118", "-c", "copy"]);
  else if (name === "four-k.mp4")
    ff(["-i", "tests/media/short.mp4", "-vf", "scale=2160:-2", "-preset", "ultrafast", "-c:a", "copy"]);
  else if (name === "starlight-soundtrack.mp4")
    ff(
      "-f lavfi -i color=c=navy:s=640x360:r=25:d=70 -f lavfi -i sine=f=330:d=70 -shortest -preset ultrafast -pix_fmt yuv420p".split(
        " ",
      ),
    );
  else if (name === "silent.mp3") ff(["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "6"]);
  else if (name === "tiny.mp4") ff(["-f", "lavfi", "-i", "testsrc2=s=320x240:r=25:d=0.4", "-pix_fmt", "yuv420p"]);
  else
    execFileSync(process.execPath, [
      "-e",
      `require("fs").writeFileSync(${JSON.stringify(f)}, ${name === "broken.mp4" ? "require('crypto').randomBytes(40000)" : "'just some notes'"})`,
    ]);
  return f;
}
export const person = () => ({
  name: "Test Person",
  email: `t${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`,
  password: "a-good-password",
});
/** A new account, straight through the API. The main test does it by hand. */
export async function join(page: Page, p = person()) {
  const base = new URL(
      page.url().startsWith("http")
        ? page.url()
        : (process.env.E2E_URL ?? `http://localhost:${process.env.E2E_PORT ?? 3100}`),
    ).origin,
    r = await page.request.post(`${base}/api/auth/sign-up/email`, { data: p, headers: { Origin: base } });
  expect(r.ok(), await r.text()).toBe(true);
  return p;
}
export const log = (page: Page) => page.getByRole("log");
export async function upload(page: Page, ...files: string[]) {
  await page.locator("input[type=file]").setInputFiles(files);
  await expect(page.getByText(/ready$/)).toHaveCount(files.length, { timeout: 45_000 });
}
export async function say(page: Page, text: string) {
  await page.locator("textarea").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}
/** Answer every question with one of its buttons and stop at the styles. Returns what was asked. */
export async function answer(page: Page, pick: (question: string, options: string[]) => string = (_, o) => o[0]!) {
  const asked: { question: string; options: string[] }[] = [],
    browse = page.getByRole("button", { name: "Browse more styles" }),
    q = log(page).getByRole("group").getByRole("button");
  for (let k = 0; k < 8; k++) {
    await expect(q.first().or(browse)).toBeVisible({ timeout: 75_000 });
    if (await browse.isVisible()) return asked;
    const options = (await q.allTextContents()).map((s) => s.trim()),
      question = await log(page)
        .getByRole("group")
        .last()
        .evaluate((e) => e.previousElementSibling?.textContent ?? "");
    asked.push({ question, options });
    const want = pick(question, options);
    await log(page).getByRole("group").getByRole("button", { name: want, exact: true }).click();
    await expect(log(page).getByText(want, { exact: true }).last()).toBeVisible();
    await page.waitForTimeout(400);
  }
  throw new Error(`More than ${asked.length} questions`);
}
/** Pick a style by name from the full gallery. */
export async function pickStyle(page: Page, name: string) {
  await page.getByRole("button", { name: "Browse more styles" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .click();
  const use = page.getByRole("dialog").getByRole("button", { name: /^Use / });
  if (await use.isVisible().catch(() => false)) await use.click();
  await expect(page.getByRole("button", { name: /^Make my video/ })).toBeVisible();
}
export async function credits(page: Page): Promise<number> {
  const r = await page.request.get("/api/credits");
  return ((await r.json()) as { balance: number }).balance;
}
export const probe = (f: string) => {
  const j = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", f], { encoding: "utf8" }),
    ) as {
      streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
      format: { duration: string };
    },
    v = j.streams.find((s) => s.codec_type === "video")!;
  return {
    w: v.width,
    h: v.height,
    codec: v.codec_name,
    sound: j.streams.some((s) => s.codec_type === "audio"),
    seconds: Number(j.format.duration),
  };
};
/** Fails the test if the page logs an error on its own. */
export function watch(page: Page) {
  const bad: string[] = [];
  page.on("pageerror", (e) => bad.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/status of (4\d\d|503)/.test(m.text())) bad.push(m.text().slice(0, 300));
  });
  return bad;
}
