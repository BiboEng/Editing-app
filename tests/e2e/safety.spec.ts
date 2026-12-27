// Private files, failed videos, and the limits.
import { expect, test } from "@playwright/test";
import { answer, credits, join, log, say, upload, VOICE } from "./helpers";

test("a failed video gives the credits back", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await join(page);
  await page.goto("/");
  await upload(page, VOICE);
  await say(page, "For YouTube FAKE_PLAN_DOWN");
  await answer(page, () => "You decide");
  await log(page).locator("ul").last().getByRole("button").first().click();
  await page.getByRole("button", { name: /^Make my video/ }).click();
  await expect.poll(() => credits(page)).toBe(9);
  await expect(log(page).getByRole("alert")).toContainText("Your credits are back", { timeout: 4 * 60_000 });
  await expect.poll(() => credits(page), { timeout: 20_000 }).toBe(10);
  await expect(page.getByRole("button", { name: /^Try again/ })).toBeVisible();
  await page.goto("/credits");
  await expect(page.getByText(/returned/i).first()).toBeVisible();
});

test("nobody else can open a project, its files or its video", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage(),
    b = await (await browser.newContext()).newPage(),
    out = await (await browser.newContext()).newPage();
  await join(a);
  await join(b);
  await a.goto("/");
  await upload(a, VOICE);
  await say(a, "For YouTube");
  const id = new URL(a.url()).pathname.split("/").at(-1)!,
    seen = await a.request
      .get(`/api/projects/${id}`)
      .then(async (r) => ({ ok: r.ok(), j: (await r.json()) as { files: { id: string; url: string }[] } }));
  expect(seen.ok).toBe(true);
  const file = seen.j.files[0]!;
  expect((await a.request.get(file.url)).ok()).toBe(true);
  for (const p of [b, out]) {
    const want = p === b ? 404 : 401;
    for (const u of [`/api/projects/${id}`, file.url]) expect((await p.request.get(u)).status(), u).toBe(want);
    for (const [u, d] of [
      [`/api/projects/${id}/send`, { text: "hi", files: [] }],
      [`/api/projects/${id}/make`, {}],
      [`/api/projects/${id}/style`, { styleId: "clean-grey-explainer" }],
    ] as const)
      expect((await p.request.post(u, { data: d })).status(), u).toBe(want);
    expect((await p.request.delete(`/api/projects/${id}`)).status()).toBe(want);
  }
  await b.goto(`/p/${id}`);
  await expect(b.locator("body")).not.toContainText("fable");
  expect((await b.goto(`/p/${id}`))!.status()).toBe(404);
});

test("odd paths, other sites and floods are turned away", async ({ page }) => {
  await join(page);
  await page.goto("/");
  for (const u of [
    "/api/media/asset/..%2f..%2f.env",
    "/api/media/asset/%00",
    "/api/media/nothing/x",
    "/api/projects/..%2f..%2fetc",
  ])
    expect([400, 404], u).toContain((await page.request.get(u)).status());
  expect(
    (await page.request.post("/api/projects", { data: {}, headers: { Origin: "https://evil.example" } })).status(),
  ).toBe(403);
  const codes = await Promise.all(
    Array.from({ length: 60 }, () => page.request.post("/api/projects", { data: {} }).then((r) => r.status())),
  );
  expect(codes).toContain(429);
  expect(codes.filter((c) => c >= 500)).toEqual([]);
});
