import { expect, test, type Page, type Route } from "@playwright/test";
import type { CatalogSearchResponse, Event } from "../../src/contracts/eventlink";

// Synthetic responses only. At this instant it is already 2 January in Vietnam.
const now = "2030-01-01T17:01:00.000Z";
const checkedAt = "2030-01-01T16:59:00.000Z";
function fixture(id: string, category: Event["category"] = "concert"): Event {
  return {
    id, title: "TEST / " + id, category, organizer: null,
    startsAt: "2030-01-02T12:00:00.000Z", endsAt: null,
    timezone: "Asia/Ho_Chi_Minh", venue: "TEST stage", city: "Hà Nội",
    country: "VN", officialUrl: null, offers: [], evidence: [],
    accessibility: { status: "unknown", details: null, evidenceIds: [] },
  };
}
function catalog(route: Route, events: Event[], nextCursor: string | null = null) {
  const data: CatalogSearchResponse = {
    events, searchSource: "catalog", persistedEventIds: events.map(e => e.id),
    warnings: [], evidence: [], freshness: { checkedAt, stale: true }, nextCursor,
  };
  return route.fulfill({ json: { ok: true, data } });
}
function outage(route: Route, status = 503) {
  const code = status === 429 ? "RATE_LIMITED" : "SERVICE_UNAVAILABLE";
  return route.fulfill({
    status, json: { ok: false, error: { code, message: "TEST internal diagnostic" } },
  });
}

async function observe(page: Page) {
  await page.clock.setFixedTime(new Date(now));
  const unexpected: string[] = [];
  page.on("pageerror", e => unexpected.push(e.message));
  page.on("console", msg => {
    if (msg.type() === "error" && /hydrat|Minified React error/i.test(msg.text()))
      unexpected.push(msg.text());
  });
  await page.route(/\/api\/(assistant|events\/search|events\/verify|watchlist)(\?|$)/, route => {
    if (route.request().method() === "GET") return route.fallback();
    unexpected.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  return unexpected;
}

test("A5 · double outage is recoverable without disclosing diagnostics or spending search quota", async ({ page }) => {
  const unexpected = await observe(page);
  const calls: string[] = [];
  await page.setViewportSize({ width: 320, height: 760 });
  await page.route("**/api/catalog/events?*", route => {
    calls.push("catalog");
    return calls.length === 1 ? outage(route) : catalog(route, [fixture("recovered", "sports")]);
  });
  await page.route("**/api/concerts?*", route => {
    calls.push("concerts");
    return outage(route);
  });
  await page.goto("/");
  const region = page.locator("#catalog");
  await expect(region.getByRole("alert")).toContainText("Chưa thể hoàn tất");
  await expect(region).not.toContainText("TEST internal diagnostic");
  await expect(region.getByRole("article")).toHaveCount(0);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(region.getByRole("alert")).toContainText("Could not complete");
  await region.getByRole("button", { name: "Retry" }).press("Enter");
  await expect(region.getByRole("article")).toHaveCount(1);
  await expect(region.getByRole("article")).toContainText("TEST / recovered");
  await expect(region.getByRole("alert")).toHaveCount(0);
  expect(calls).toEqual(["catalog", "concerts", "catalog"]);
  expect(unexpected).toEqual([]);
});

test("A5 · a filtered outage cannot replace sports with the concert fallback", async ({ page }) => {
  const unexpected = await observe(page);
  const topics: (string | null)[] = [];
  await page.route("**/api/concerts?*", route => {
    unexpected.push("concert fallback");
    return outage(route);
  });
  await page.route("**/api/catalog/events?*", route => {
    const topic = new URL(route.request().url()).searchParams.get("categories");
    topics.push(topic);
    if (!topic) return catalog(route, [fixture("opening")]);
    return topics.length === 2 ? outage(route) : catalog(route, [fixture("run", "sports")]);
  });
  await page.goto("/");
  const region = page.locator("#catalog");
  await expect(region.getByRole("article")).toContainText("TEST / opening");
  const sports = region.getByRole("button", { name: "Thể thao", exact: true });
  await sports.click();
  await expect(region.getByRole("alert")).toBeVisible();
  await expect(sports).toHaveAttribute("aria-pressed", "true");
  await region.getByRole("button", { name: "Thử lại" }).click();
  await expect(region.getByRole("article")).toContainText("TEST / run");
  await expect(region).not.toContainText("TEST / opening");
  expect(topics).toEqual([null, "sports", "sports"]);
  expect(unexpected).toEqual([]);
});

test("A5 · a rate-limited first page stays on the same endpoint and needs explicit retry", async ({ page }) => {
  const unexpected = await observe(page);
  let attempts = 0;
  await page.route("**/api/concerts?*", route => {
    unexpected.push("unexpected fallback on 429");
    return outage(route);
  });
  await page.route("**/api/catalog/events?*", route =>
    ++attempts === 1 ? outage(route, 429) : catalog(route, [fixture("after-limit")]));
  await page.goto("/");
  const region = page.locator("#catalog");
  await expect(region.getByRole("alert")).toContainText("giới hạn");
  expect(attempts).toBe(1);
  await region.getByRole("button", { name: "Thử lại" }).click();
  await expect(region.getByRole("article")).toContainText("TEST / after-limit");
  expect(attempts).toBe(2);
  expect(unexpected).toEqual([]);
});

test("A5 · midnight in Vietnam, sparse pages, distinct showtimes and repeated cursor", async ({ page }) => {
  const unexpected = await observe(page);
  const token = "TEST/a+b=?&";
  const cursors: (string | null)[] = [];
  const priorDay = { ...fixture("yesterday"), startsAt: "2030-01-01T16:50:00.000Z" };
  const ended = { ...priorDay, id: "ended", title: "TEST / ended", endsAt: checkedAt };
  const festival = { ...priorDay, id: "spanning", title: "TEST / festival", endsAt: "2030-01-03T10:00:00.000Z" };
  const early = { ...fixture("morning"), title: "TEST / encore", startsAt: "2030-01-01T17:00:00.000Z" };
  const late = { ...fixture("evening"), title: early.title };
  await page.route("**/api/catalog/events?*", route => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    cursors.push(cursor);
    return catalog(route, cursor ? [festival, early, late] : [priorDay, ended], token);
  });
  await page.goto("/");
  const region = page.locator("#catalog");
  const more = region.getByRole("button", { name: "Xem thêm lịch" });
  await expect(more).toBeVisible();
  await expect(region.getByRole("article")).toHaveCount(0);
  await more.click();
  await expect(region.getByRole("article")).toHaveCount(3);
  await expect(region.getByRole("heading", { name: festival.title })).toHaveCount(1);
  const shows = region.getByRole("link", { name: early.title, exact: true });
  await expect(shows).toHaveCount(2);
  await expect(shows.first()).toHaveAttribute("href", /\/events\/morning\b/);
  await expect(shows.last()).toHaveAttribute("href", /\/events\/evening\b/);
  await expect(more).toHaveCount(0);
  expect(cursors).toEqual([null, token]);
  expect(unexpected).toEqual([]);
});

test("A5 · the latest topic wins even when the previous response arrives last", async ({ page }) => {
  const unexpected = await observe(page);
  const pending = Promise.withResolvers<void>();
  const issued = Promise.withResolvers<void>();
  const settled = Promise.withResolvers<void>();
  await page.route("**/api/catalog/events?*", async route => {
    const topic = new URL(route.request().url()).searchParams.get("categories");
    if (topic === "concert") {
      issued.resolve();
      await pending.promise;
      try {
        await catalog(route, [fixture("late-response")]);
      } finally {
        settled.resolve();
      }
      return;
    }
    return catalog(route, [fixture(topic || "initial", "sports")]);
  });
  await page.goto("/");
  const region = page.locator("#catalog");
  await expect(region.getByRole("article")).toContainText("TEST / initial");
  const sports = region.getByRole("button", { name: "Thể thao", exact: true });
  try {
    await region.getByRole("button", { name: "Âm nhạc", exact: true }).click();
    await issued.promise;
    await expect(region).toHaveAttribute("aria-busy", "true");
    await sports.click();
    await expect(region.getByRole("article")).toContainText("TEST / sports");
  } finally {
    pending.resolve();
  }
  await settled.promise;
  await expect(sports).toHaveAttribute("aria-pressed", "true");
  await expect(region.getByRole("article")).toHaveCount(1);
  await expect(region).not.toContainText("TEST / late-response");
  expect(unexpected).toEqual([]);
});

test("A5 · the catalog remains usable at seven widths with reduced motion and data saver", async ({ page }) => {
  const unexpected = await observe(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const event = fixture("layout");
  await page.route("**/api/catalog/events?*", route => catalog(route, [event]));
  await page.goto("/");
  const region = page.locator("#catalog");
  await expect(region.getByRole("article")).toContainText("Chưa rõ giá");
  await page.getByRole("button", { name: "Tiết kiệm dữ liệu" }).click();
  await expect(region.getByRole("article").locator("img")).toHaveCount(0);
  const details = region.getByRole("link", { name: "Chi tiết sự kiện" });
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await test.step(String(width) + "px", async () => {
      await page.setViewportSize({ width, height: 844 });
      await details.focus();
      await expect(details).toBeFocused();
      await expect(details).toBeInViewport();
      await expect.poll(() => page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.clientWidth;
      })).toBeLessThanOrEqual(1);
    });
  }
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(region.getByRole("article")).toContainText("Price unknown");
  await expect(region.getByRole("link", { name: "Event details" })).toBeVisible();
  expect(unexpected).toEqual([]);
});
