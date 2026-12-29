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

// The FE delivery is explicitly an isolated preview, not the Discover hero.
 // The five home regressions above remain mandatory; cinematic playback and
 // network failure are covered by cinematic-hero.spec.ts. Test the remaining
 // missing edge cases without skipping based on main-page video absence.
test("cinematic preview at 320px: no overflow and accessible navigation", async ({page}) => {
  await page.setViewportSize({width:320,height:844});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/concerts/preview");
  await expect(page.getByTestId("cinematic-hero")).toBeVisible();
  await expect(page.getByRole("link",{name:"Khám phá concert"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Xem lịch diễn"})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.getByTestId("cinematic-video")).toHaveCount(0);
});
test("cinematic preview: denied autoplay preserves the primary navigation", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.addInitScript(()=>{
    HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException("TEST FIXTURE autoplay denied","NotAllowedError"));
  });
  await page.goto("/concerts/preview");
  await expect(page.getByRole("status").filter({hasText:"Tự động phát bị chặn"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Phát video",exact:true})).toBeEnabled();
  await expect(page.getByRole("link",{name:"Khám phá concert"})).toHaveAttribute("href","/concerts");
  await page.getByRole("link",{name:"Khám phá concert"}).click({trial:true});
  await expect(page.getByTestId("cinematic-video")).toHaveJSProperty("paused",true);
});
