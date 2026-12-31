import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { Event as Listing } from "../../src/contracts/eventlink";

// Local replay only. Published catalog facts at a fixed time. No external requests.
const at = "2026-12-31T08:00:00.000Z";
const events: Listing[] = JSON.parse(
  readFileSync(
    "docs/data/research/nationwide-research-round2/release/catalog-batch-04.json",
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

// Synthetic watch records only. The show and its schedule come from the release.
async function watches(page: Page) {
  await page.route("**/api/watchlist", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          watches: [show.id, "missing-fixture"].map((eventId, i) => ({
            id: "watch-" + i,
            eventId,
            eventTitle: i ? "TEST — missing schedule" : show.title,
            enabled: !i,
            lastCheckedAt: null,
            nextCheckAt: null,
            status: "UNKNOWN",
            changes: [],
            evidence: [],
          })),
        },
      },
    }),
  );
}

test("watch calendar loads on demand and separates known endings from read errors", async ({
  page,
}) => {
  await fixture(page);
  await watches(page);
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/events/")) requests++;
  });
  await page.goto("/watchlist");
  const timeline = page.locator(".watch-timeline");
  await expect(timeline).toContainText("1 đang theo dõi");
  expect(requests).toBe(0);
  await timeline.getByRole("button", { name: "Xem lịch cá nhân" }).click();
  await expect(timeline.locator("li strong")).toContainText("Còn");
  await expect(timeline).toContainText("Chưa rõ lịch");
  expect(requests).toBe(2);
  await page.clock.setFixedTime(new Date(Date.parse(show.endsAt!) + 60000));
  await timeline.getByText("Ẩn lịch").click();
  await timeline.getByText("Xem lịch cá nhân").click();
  await expect(timeline).toContainText("Đã kết thúc");
  await expect(timeline.locator("li strong")).toHaveCount(0);
});

test("meal split keeps unknowns and warns before the last cost is filled", async ({
  page,
}) => {
  await page.goto("/planner");
  await page.getByRole("button", { name: "Tách tiền ăn và phát sinh" }).click();
  const inputs = page.locator(".planner-form input[type=number]");
  for (const [i, v] of ["100000", "70000", "20000", "30000"].entries())
    await inputs.nth(i).fill(v);
  await expect(page.locator(".budget-result")).toContainText(
    "Đã vượt ngân sách ít nhất",
  );
  await expect(page.locator(".cost-figure span")).toHaveCount(3);
  await expect(page.locator(".budget-total")).toContainText("Chưa rõ");
  await inputs.nth(4).fill("5000");
  await expect(page.locator(".cost-figure span")).toHaveCount(4);
  await expect(page.locator(".budget-total")).toContainText(/125[.,]000/);
});

for (const path of [
  "/",
  "/map",
  "/events/" + show.id,
  "/assistant",
  "/planner",
  "/watchlist",
]) {
  test("Sprint 7 responsive layout " + path, async ({ page }) => {
    await fixture(page);
    await watches(page);
    await page.route("**/api/catalog/map*", (r) =>
      r.fulfill({
        json: {
          ok: true,
          data: {
            events: [],
            nextCursor: null,
            evidence: [],
            warnings: [],
            freshness: { checkedAt: at, stale: true },
            persistedEventIds: [],
          },
        },
      }),
    );
    await page.goto(path);
    if (path.startsWith("/events/")) {
      await expect(page.locator(".run-sheet")).toContainText("Kết thúc");
      await expect(page.getByRole("timer")).toBeVisible();
    }
    if (path === "/watchlist") {
      await page.getByRole("button", { name: "Xem lịch cá nhân" }).click();
      await expect(page.locator(".watch-timeline li")).toHaveCount(2);
    }
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 820 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: path + " at " + width,
        })
        .toBeLessThanOrEqual(width + 1);
    }
  });
}
