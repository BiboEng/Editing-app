// Layout, keyboard and small screens.
import { expect, test } from "@playwright/test";
import { join, watch } from "./helpers";

test("works from the keyboard", async ({ page }) => {
  const errors = watch(page);
  await join(page);
  await page.goto("/");
  const names: string[] = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement === document.body)) break;
    names.push(
      await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return e.getAttribute("aria-label") || e.textContent?.trim() || e.tagName;
      }),
    );
    // The ring fades in, so give it a moment.
    const ring = () =>
      page.evaluate(() => {
        let e: Element | null = document.activeElement;
        for (let k = 0; e && k < 4; k++, e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.outlineStyle !== "none" || /43, 105, 214/.test(s.boxShadow)) return true;
        }
        return false;
      });
    await expect.poll(ring, { message: `focus shows on ${names.at(-1)}`, timeout: 3000 }).toBe(true);
  }
  expect(names.join("|")).toMatch(/Video editing/);
  expect(names.join("|")).toMatch(/Credits/);
  expect(errors).toEqual([]);
});

test("the sidebar is a menu on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await join(page);
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu.getByRole("link", { name: /Past projects/ })).toBeVisible();
  await expect(menu.getByText("Coming soon").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("empty pages say what to do next", async ({ page }) => {
  await join(page);
  await page.goto("/projects");
  await expect(page.getByRole("main")).toContainText(/video/i);
  await page.goto("/credits");
  await expect(page.getByRole("main")).toContainText("10");
  await expect(page.getByRole("button", { name: /Buy credits/ })).toBeDisabled();
  await expect(page.getByRole("main")).toContainText(/Coming soon/);
  await page.goto("/settings");
  await expect(page.getByRole("main")).toBeVisible();
  await page.goto("/account");
  await expect(page.getByRole("main").getByLabel("Email")).toHaveValue(/@example\.com$/);
});
