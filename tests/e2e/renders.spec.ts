// Finished files from the less usual uploads: only a voice, several files joined, several files apart.
import { expect, type Page, test } from "@playwright/test";
import { answer, credits, join, made, pickStyle, probe, say, SCREEN, upload } from "./helpers";

const SHORT = "tests/media/short.mp4",
  VOICE = "tests/media/short.mp3",
  go = (page: Page) => page.getByRole("button", { name: /^Make my video/ }).click(),
  films = (page: Page) => page.locator("section video[aria-label]");
async function save(page: Page, name: string, nth = 0) {
  const wait = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download" }).nth(nth).click();
  const f = `.tmp/playwright-out/${name}.mp4`;
  await (await wait).saveAs(f);
  return probe(f);
}

test("a voice recording becomes a video", async ({ page }) => {
  test.setTimeout(8 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, VOICE);
  await say(page, "For Instagram stories");
  await answer(page, () => "You decide");
  await pickStyle(page, "Clean grey explainer");
  await go(page);
  await expect(films(page)).toHaveCount(1, { timeout: 6 * 60_000 });
  const v = await save(page, "voice");
  expect([v.w, v.h, v.sound]).toEqual([1080, 1920, true]);
  expect(v.seconds).toBeGreaterThan(4);
  expect(await credits(page)).toBe(9);
});

test("two files joined into one video", async ({ page }) => {
  test.setTimeout(8 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, SHORT, SCREEN);
  await say(page, "For my YouTube channel");
  await answer(page, (_q, o) => o.find((x) => /join/i.test(x)) ?? "You decide");
  await pickStyle(page, "Talk with cutaways");
  await go(page);
  await expect(films(page)).toHaveCount(1, { timeout: 6 * 60_000 });
  const v = await save(page, "joined");
  expect([v.w, v.h, v.sound]).toEqual([1920, 1080, true]);
  expect(await credits(page)).toBe(9);
});

test("two files edited separately", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, SHORT, VOICE);
  await say(page, "For TikTok");
  await answer(page, (_q, o) => o.find((x) => /each one/i.test(x)) ?? "You decide");
  await page.getByRole("button", { name: "Browse more styles" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /^Split-screen whiteboard/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await pickStyle(page, "Clean grey explainer");
  await expect(page.getByRole("button", { name: /^Make my videos \(2 credits\)/ })).toBeVisible();
  await go(page);
  await expect(films(page)).toHaveCount(2, { timeout: 8 * 60_000 });
  expect(await credits(page)).toBe(8);
  for (const k of [0, 1]) expect((await save(page, `apart${k}`, k)).h).toBe(1920);
});

test("a recording of almost two minutes, to the end", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, made("two-minutes.mp3"));
  await say(page, "For Instagram");
  await answer(page, () => "You decide");
  await pickStyle(page, "Clean grey explainer");
  await expect(page.getByRole("button", { name: /^Make my video \(2 credits\)/ })).toBeVisible();
  await go(page);
  await expect(films(page)).toHaveCount(1, { timeout: 18 * 60_000 });
  const v = await save(page, "two-minutes");
  expect([v.w, v.h, v.sound]).toEqual([1080, 1920, true]);
  expect(v.seconds).toBeGreaterThan(80);
  expect(await credits(page)).toBe(8);
});

test("4K footage", async ({ page }) => {
  test.setTimeout(12 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, made("four-k.mp4"));
  await say(page, "For TikTok");
  await answer(page, () => "You decide");
  await pickStyle(page, "Big word and app cards");
  await go(page);
  await expect(films(page)).toHaveCount(1, { timeout: 10 * 60_000 });
  const v = await save(page, "four-k");
  expect([v.w, v.h, v.sound]).toEqual([1080, 1920, true]);
});

test("a talking video of almost two minutes, to the end", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, made("two-minutes.mp4"));
  await say(page, "For TikTok");
  await answer(page, () => "You decide");
  await pickStyle(page, "Big word and app cards");
  await go(page);
  await expect(films(page)).toHaveCount(1, { timeout: 28 * 60_000 });
  const v = await save(page, "two-minutes-talking");
  expect([v.w, v.h, v.sound]).toEqual([1080, 1920, true]);
  expect(v.seconds).toBeGreaterThan(80);
  expect(await credits(page)).toBe(8);
});
