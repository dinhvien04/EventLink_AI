import { expect, test, type Page } from "@playwright/test";

// Synthetic empty catalog/search responses. No real provider or database request.
// Do not make the eventual cinematic implementation depend on exact artwork,
// video filename, animation library, color, or copy.
const empty = {
  events: [], evidence: [], warnings: [],
  freshness: { checkedAt: null, stale: false }, persistedEventIds: [],
  searchSource: "catalog", nextCursor: null,
};
const hero = (page: Page) => page.locator(".discover-hero");
const cta = (page: Page) => hero(page).getByRole("button", { name: "Tìm sự kiện", exact: true });

async function mockApis(page: Page) {
  const searchBodies: unknown[] = [];
  // Do not reach third-party assets or services from a local QA fixture.
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue() : route.abort("blockedbyclient"));
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/catalog/events")
      return route.fulfill({ json: { ok: true, data: empty } });
    if (pathname === "/api/events/search") {
      searchBodies.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true, data: empty } });
    }
    // Other workspace endpoints are deliberately unavailable in this fixture.
    return route.fulfill({ status: 503, json: { ok: false, error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE unavailable" } } });
  });
  return searchBodies;
}

async function assertHeroUsable(page: Page) {
  await expect(page.getByRole("heading", { name: "Sự kiện trong danh mục", exact: true })).toBeVisible();
  await expect(hero(page)).toBeVisible();
  await expect(hero(page).getByRole("heading", { level: 1 })).toBeVisible();
  await expect(hero(page).getByRole("heading", { level: 1 })).not.toBeEmpty();
  await expect(cta(page)).toBeEnabled();
  // Real pointer hit testing (not force-click): decorative layers cannot
  // cover the action when the media is loading, broken, or disabled.
  await cta(page).click({ trial: true });
  const width = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(width.scroll).toBeLessThanOrEqual(width.viewport);
}

test("desktop hero: readable, actionable, catalog-first and no automatic web search", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const searches = await mockApis(page);
  await page.goto("/");
  await assertHeroUsable(page);
  await expect(page.getByRole("heading", { name: "Sự kiện trong danh mục", exact: true })).toBeVisible();
  expect(searches).toEqual([]);
  await hero(page).getByRole("textbox", { name: "Bạn muốn tìm gì?" }).fill("TEST FIXTURE concerts");
  await cta(page).focus();
  await expect(cta(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => searches.length).toBe(1);
  expect(searches[0]).toMatchObject({ keyword: "TEST FIXTURE concerts", locale: "vi" });
});

for (const width of [320, 390]) {
  test(`mobile hero at ${width}px: no horizontal overflow, search and language accessible`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const searches = await mockApis(page);
    await page.goto("/");
    await assertHeroUsable(page);
    await cta(page).click();
    await expect.poll(() => searches.length).toBe(1);
    await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
    await expect(hero(page).getByRole("heading", { level: 1 })).toBeVisible();
    await expect(hero(page).getByRole("button", { name: "Find events", exact: true })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("data saver: disabled decoration, persistent preference and working hero", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApis(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Tiết kiệm dữ liệu" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-low-data", "true");
  await expect(hero(page).locator(".hero-graphic")).toBeHidden();
  await assertHeroUsable(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "Tiết kiệm dữ liệu" })).toHaveAttribute("aria-pressed", "true");
  await assertHeroUsable(page);
  // A future video may be removed entirely or remain paused.
  await expect.poll(() => hero(page).locator("video").evaluateAll(nodes => nodes.every(node => (node as HTMLVideoElement).paused))).toBe(true);
});

test("reduced motion: computed CSS honors preference; no background video playback", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApis(page);
  await page.goto("/");
  await assertHeroUsable(page);
  const motion = await cta(page).evaluate(el => {
    const style = getComputedStyle(el);
    return { duration: style.transitionDuration, scroll: getComputedStyle(document.documentElement).scrollBehavior };
  });
  expect(motion.duration.split(",").every(value => parseFloat(value) === 0)).toBe(true);
  expect(motion.scroll).toBe("auto");
  await expect.poll(() => hero(page).locator("video").evaluateAll(nodes => nodes.every(node => (node as HTMLVideoElement).paused))).toBe(true);
});

// On the current main there is no cinematic media. These are explicit skips,
// NOT a passing video test. FE should set EVENTLINK_EXPECT_CINEMATIC_HERO=1
// in its merge gate once video lands; that turns missing media into failure.
async function requireVideo(page: Page) {
  await expect(page.getByRole("heading", { name: "Sự kiện trong danh mục", exact: true })).toBeVisible();
  if (process.env.EVENTLINK_EXPECT_CINEMATIC_HERO === "1")
    await expect.poll(() => hero(page).locator("video").count(), { message: "Cinematic hero is required by the release gate" }).toBeGreaterThan(0);
  else test.skip(await hero(page).locator("video").count() === 0, "Cinematic video not present on main; enable strict gate after FE lands");
}
test("cinematic video: decorative, silent and never blocks primary action", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApis(page);
  await page.goto("/");
  await assertHeroUsable(page);
  await requireVideo(page);
  for (const video of await hero(page).locator("video").all()) {
    const semantics = await video.evaluate(node => {
      const el = node as HTMLVideoElement;
      return { muted: el.muted, controls: el.controls, hidden: !!el.closest('[aria-hidden="true"]'), inline: el.playsInline };
    });
    expect(semantics).toEqual({ muted: true, controls: false, hidden: true, inline: true });
  }
});

test("cinematic video: blocked media leaves the hero and search functional", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const searches = await mockApis(page);
  await page.goto("/");
  await requireVideo(page);
  // Block network media (including preload by extension) and simulate an
  // autoplay denial. Browser assets, not production data, are fault-injected.
  let blocked = 0;
  await page.route("**/*", route => {
    if (route.request().resourceType() === "media" || /\.(mp4|webm|mov|m4v)(?:\?|$)/i.test(route.request().url())) {
      blocked++;
      return route.abort("failed");
    }
    return route.fallback();
  });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("TEST FIXTURE autoplay denied", "NotAllowedError"));
  });
  await page.reload();
  // The video may be unmounted on failure; the media request must actually
  // have been attempted so this test cannot pass without exercised failure.
  await expect.poll(() => blocked).toBeGreaterThan(0);
  await assertHeroUsable(page);
  // Require a fallback visual surface, not only a surviving search form.
  const hasVisualFallback = await hero(page).evaluate(el => {
    const style = getComputedStyle(el);
    return style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.backgroundImage !== "none" ||
      !!el.querySelector("video[poster]") || Array.from(el.querySelectorAll("img")).some(img => img.complete && img.naturalWidth > 0);
  });
  expect(hasVisualFallback).toBe(true);
  await expect.poll(() => hero(page).locator("video").evaluateAll(nodes => nodes.every(node => (node as HTMLVideoElement).paused))).toBe(true);
  await cta(page).click();
  await expect.poll(() => searches.length).toBe(1);
});
