// Coming back, starting over and changing your mind: everything around a video that should not lose anything.
import { expect, test } from "@playwright/test";
import { answer, join, log, made, say, TALK, upload, VOICE, watch } from "./helpers";

const NEW = "What would you like to edit?";

test("a refresh before sending keeps the file and the note", async ({ page }) => {
  const errors = watch(page);
  await join(page);
  await page.goto("/");
  await page.locator("textarea").fill("half a thought");
  await upload(page, TALK);
  await page.reload();
  await expect(page.getByText(/ready$/)).toHaveCount(1);
  await expect(page.locator("textarea")).toHaveValue("half a thought");
  await page.goto("/projects");
  await expect(page.getByRole("main")).toContainText("Not sent yet");
  await page.getByRole("main").getByRole("listitem").getByRole("link").click();
  await page.getByRole("button", { name: /^Remove/ }).click();
  await expect(page.getByText(/ready$/)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("textarea")).toBeVisible();
  await expect(page.getByText(/ready$/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the sidebar and the New video button both start an empty page, and Back returns", async ({ page }) => {
  const errors = watch(page);
  await join(page);
  await page.goto("/");
  for (const start of ["sidebar", "button"]) {
    await upload(page, VOICE);
    await say(page, "For YouTube");
    await expect(log(page).getByRole("group").first()).toBeVisible({ timeout: 75_000 });
    const old = page.url();
    if (start === "sidebar")
      await page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: /Video editing/ })
        .click();
    else await page.getByRole("link", { name: "New video" }).click();
    await expect(page.getByRole("heading", { name: NEW })).toBeVisible();
    await expect(log(page).locator("> *")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(old);
    await expect(log(page).getByText("For YouTube")).toBeVisible();
    await page.goto("/");
  }
  expect(errors).toEqual([]);
});

test("a song that comes along is the music: nothing to join, nothing to pay", async ({ page }) => {
  await join(page);
  await page.goto("/");
  await upload(page, TALK, made("starlight-soundtrack.mp4"));
  await say(page, "Use the starlight music in the background, for TikTok");
  await expect(log(page).getByText(/“starlight-soundtrack” as the background music/)).toBeVisible({ timeout: 75_000 });
  const asked = await answer(page);
  expect(asked.some((q) => /join/i.test(q.question))).toBe(false);
  await log(page).locator("ul").last().getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /^Make my video/ })).toHaveText(/1 credit\)/);
});

test("another style can be picked before making it, and voice-only styles say so", async ({ page }) => {
  await join(page);
  await page.goto("/");
  await upload(page, TALK);
  await say(page, "For TikTok");
  await answer(page);
  await log(page).locator("ul").last().getByRole("button").first().click();
  await page.getByRole("button", { name: "Pick another style" }).click();
  const all = page.getByRole("dialog");
  await expect(all.getByText(/you won.t be seen/)).toHaveCount(8);
  await all.getByRole("button", { name: /^Product launch/ }).click();
  await expect(log(page).getByText(/you won't be seen in the video/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Make my video/ })).toHaveCount(1);
});

test("a project can be renamed", async ({ page }) => {
  await join(page);
  await page.goto("/");
  await upload(page, VOICE);
  await say(page, "For YouTube");
  await page.goto("/projects");
  await page.getByRole("button", { name: /^Rename/ }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("My fable");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("main").getByText("My fable")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main").getByText("My fable").first()).toBeVisible();
});
