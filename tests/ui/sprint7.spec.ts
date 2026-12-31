import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Event as Listing } from "../../src/contracts/eventlink";

// Local replay only. Published catalog facts at a fixed time. No external requests.
const at = "2026-12-31T08:00:00.000Z";
const events: Listing[] = JSON.parse(
  readFileSync(
    "docs/nationwide-research-round2/release/catalog-batch-04.json",
    "utf8",
  ),
).items.map((i: { event: Listing }) => i.event);
const show = events.find((e) => e.category === "concert" && e.endsAt)!;
async function fixture(page: Page) {
  await page.clock.setFixedTime(new Date(at));
  await page.route("**/api/catalog/events?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const picks = events.filter(
      (e) =>
        (!q.has("categories") || q.get("categories") === e.category) &&
        (!q.has("city") || e.city === q.get("city")),
    );
    return r.fulfill({
      json: {
        ok: true,
        data: {
          events: picks,
          nextCursor: null,
          evidence: [],
          warnings: [],
          freshness: { checkedAt: at, stale: true },
          persistedEventIds: picks.map((e) => e.id),
        },
      },
    });
  });
  await page.route("**/api/events/*", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: { event: events.find((e) => r.request().url().endsWith(e.id)) },
      },
    }),
  );
}
test("stage opts into mobile video, stops on scene change and respects motion", async ({
  page,
}) => {
  await fixture(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const videos: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".mp4")) videos.push(r.url());
  });
  await page.goto("/");
  const button = page.getByRole("button", { name: "Bật video" });
  await expect(button).toBeVisible();
  expect(videos).toHaveLength(0);
  await button.click();
  await expect(page.locator(".discover-hero video")).toHaveAttribute(
    "data-playing",
    "true",
  );
  expect(
    videos.every((url) => url.endsWith("concert-loop-mobile.mp4")),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Cảnh sau" }).click();
  await expect(page.locator(".discover-hero video")).toHaveCount(0);
  await page.getByRole("button", { name: "Cảnh trước" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(button).toHaveCount(0);
});
test("city, concert and free filters share a query without promoting unknown prices", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/");
  await page.getByLabel("Khám phá theo thành phố").selectOption("Hà Nội");
  await page.getByRole("button", { name: "Concert sắp tới" }).click();
  await expect(page.locator(".reel-track")).toContainText(show.title);
  const req = page.waitForRequest((r) => r.url().includes("freeOnly=true"));
  await page.getByRole("button", { name: "Vào cửa miễn phí" }).click();
  const q = new URL((await req).url()).searchParams;
  expect(q.get("city")).toBe("Hà Nội");
  expect(q.get("categories")).toBe("concert");
  await expect(page.locator("#catalog")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator(".reel-item, .discovery-catalog-row")).toHaveCount(
    0,
  );
});
