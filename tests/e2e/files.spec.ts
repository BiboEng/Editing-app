// Files the site should refuse, explain, or handle differently.
import { expect, test } from "@playwright/test";
import { answer, join, log, made, say, SCREEN, TALK, upload, VOICE, watch } from "./helpers";

test("says why a file is refused, and keeps the others", async ({ page }) => {
  const errors = watch(page);
  await join(page);
  await page.goto("/");
  await page
    .locator("input[type=file]")
    .setInputFiles([made("too-long.mp4"), made("notes.txt"), made("broken.mp4"), VOICE]);
  await expect(page.getByText(/up to 2:00/).first()).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/ready$/)).toHaveCount(1, { timeout: 45_000 });
  await expect(page.getByText(/notes\.txt/).first()).toBeVisible();
  await expect(page.getByText(/broken\.mp4/).first()).toBeVisible();
  for (const n of ["too-long.mp4", "notes.txt", "broken.mp4"])
    await page.getByRole("button", { name: `Remove ${n}` }).click();
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("the server refuses them too", async ({ page }) => {
  await join(page);
  await page.goto("/");
  const id = await page.request
      .post("/api/projects", { data: {} })
      .then(async (r) => ((await r.json()) as { id: string }).id),
    fs = await import("node:fs");
  for (const [name, type, why] of [
    ["too-long.mp4", "video/mp4", /up to 2:00/],
    ["broken.mp4", "video/mp4", /can.t|couldn.t|doesn.t|isn.t|not/i],
    ["tiny.mp4", "video/mp4", /short/i],
  ] as const) {
    const r = await page.request.post(`/api/uploads?project=${id}&name=${name}`, {
      data: fs.readFileSync(made(name)),
      headers: { "Content-Type": type },
    });
    expect(r.status(), name).toBeGreaterThanOrEqual(400);
    expect(r.status(), name).toBeLessThan(500);
    expect(await r.text(), name).toMatch(why);
  }
});

test("a voice recording gets styles that need no camera", async ({ page }) => {
  const errors = watch(page);
  await join(page);
  await page.goto("/");
  await upload(page, VOICE);
  await say(page, "A short fable for YouTube");
  await answer(page, () => "You decide");
  await expect(log(page).locator("ul").last().getByRole("button")).toHaveCount(3);
  await page.getByRole("button", { name: "Browse more styles" }).click();
  const all = page.getByRole("dialog");
  await expect(all).toBeVisible();
  await expect(all.getByRole("listitem")).toHaveCount(31);
  expect(errors).toEqual([]);
});

test("several files: asks whether to combine them, and prices both answers", async ({ page }) => {
  await join(page);
  await page.goto("/");
  await upload(page, TALK, SCREEN);
  await say(page, "For Instagram");
  const asked = await answer(page, (q, o) =>
    /combine|one video|separate/i.test(q + o.join()) ? o.find((x) => /each|separate/i.test(x))! : "You decide",
  );
  expect(asked[0]!.options.join(" ")).toMatch(/one video|combine/i);
  await log(page).locator("ul").last().getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /^Make my video/ })).toHaveText(/2 credits\)/);
});
