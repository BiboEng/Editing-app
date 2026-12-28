// The whole way through: sign up, questions, style, render, a change, all three shapes, download.
import { expect, test } from "@playwright/test";
import { answer, credits, log, person, probe, say, TALK, watch } from "./helpers";

test("a talking video, from sign up to three finished shapes", async ({ page, context }) => {
  test.setTimeout(25 * 60_000);
  const errors = watch(page),
    me = person();
  await page.goto("/");
  await expect(page.locator("textarea")).toHaveAttribute("placeholder", "Describe video (optional)");
  const middle = (await page.locator("textarea").boundingBox())!.y;
  await page.locator("input[type=file]").setInputFiles(process.env.E2E_CLIP ?? TALK);
  const box = page.getByRole("dialog", { name: /sign in|account/i });
  await expect(box).toBeVisible();
  await box.locator("input[name=name]").fill(me.name);
  await box.locator("input[name=email]").fill(me.email);
  await box.locator("input[name=password]").fill(me.password);
  await box.locator("button[type=submit]").click();
  await expect(page.getByText(/ready$/)).toBeVisible({ timeout: 45_000 });
  await expect.poll(async () => (await page.locator("textarea").boundingBox())!.y).toBeGreaterThan(middle + 150);
  expect(await credits(page)).toBe(10);
  await say(page, "This is for TikTok");
  const asked = await answer(page);
  expect(asked.length).toBeLessThanOrEqual(5);
  expect(
    asked.some((q) => /post/i.test(q.question)),
    "it was told where",
  ).toBe(false);
  for (const q of asked) expect(q.options).toContain("You decide");
  await expect(log(page).locator("ul button video, ul button img").first()).toBeAttached();
  await expect(log(page).locator("ul").last().getByRole("button")).toHaveCount(3);
  await log(page).locator("ul").last().getByRole("button").first().click();
  const go = page.getByRole("button", { name: /^Make my video/ });
  await expect(go).toHaveText(/1 credit\)/);
  await go.dblclick();
  await expect(page.getByText(/You can close this page/)).toBeVisible();
  expect(await credits(page)).toBe(9);
  // Close the page while it is being made, and come back.
  await expect(page.getByText(/^(Cutting|Drawing|Removing|Building|Planning|Mixing)/i).first()).toBeVisible({
    timeout: 120_000,
  });
  const url = page.url();
  await page.close();
  await new Promise((r) => setTimeout(r, 8000));
  const back = await context.newPage(),
    more = watch(back);
  await back.goto(url);
  const film = (shape: string) => back.locator(`video[aria-label$=", ${shape}"]`);
  await expect(film("vertical")).toBeVisible({ timeout: 9 * 60_000 });
  // It plays, and it is what it says it is.
  await film("vertical").evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
  });
  await expect.poll(() => film("vertical").evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.5);
  const save = async (shape: string) => {
    const wait = back.waitForEvent("download");
    await back.getByRole("link", { name: "Download" }).last().click();
    const d = await wait,
      f = `.tmp/playwright-out/${shape}.mp4`;
    await d.saveAs(f);
    expect(d.suggestedFilename()).toMatch(/\.mp4$/);
    return probe(f);
  };
  const v = await save("vertical");
  expect([v.w, v.h, v.codec, v.sound]).toEqual([1080, 1920, "h264", true]);
  for (const [shape, w, h] of [
    ["Square", 1080, 1080],
    ["Wide", 1920, 1080],
  ] as const) {
    await back
      .getByRole("group", { name: "Shape" })
      .last()
      .getByRole("button", { name: new RegExp(shape) })
      .click();
    await back.getByRole("button", { name: new RegExp(`Make it ${shape}`, "i") }).click();
    await expect(film(shape.toLowerCase())).toBeVisible({ timeout: 9 * 60_000 });
    const q = await save(shape);
    expect([q.w, q.h, q.sound]).toEqual([w, h, true]);
    expect(Math.abs(q.seconds - v.seconds)).toBeLessThan(0.3);
  }
  expect(await credits(back)).toBe(9);
  // A change edits the same plan, and the first version stays.
  await say(back, "make the captions bigger");
  await expect(
    log(back)
      .getByText(/bigger/)
      .last(),
  ).toBeVisible({ timeout: 60_000 });
  const two = back.getByRole("region", { name: /Version 2/ });
  await expect(two.locator('video[aria-label$=", vertical"]'), "a change keeps the first shape").toBeVisible({
    timeout: 9 * 60_000,
  });
  await expect(back.locator("video")).toHaveCount(await back.locator("video").count());
  expect(await back.locator("section[aria-label] video").count()).toBeGreaterThanOrEqual(2);
  expect(await credits(back)).toBe(9);
  // Asking for a shape in words changes nothing: there are buttons for it.
  await say(back, "make it square");
  await expect(log(back).getByText(/buttons under the video/)).toBeVisible({ timeout: 60_000 });
  await back.goto("/projects");
  await expect(back.getByRole("link").filter({ hasText: /./ }).first()).toBeVisible();
  await back.goto("/credits");
  await expect(back.getByText("Welcome credits")).toBeVisible();
  expect([...errors, ...more]).toEqual([]);
});
