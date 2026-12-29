import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const preview = "/concerts/preview";
const videos = "**/media/cinematic/*.mp4";

test("desktop: real video, three-scene 30-second loop, pause and keyboard, accessibility", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(preview);
  const video = page.getByTestId("cinematic-video");
  await expect(video).toHaveAttribute("src", "/media/cinematic/concert-loop.mp4");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15000 }).toBeGreaterThan(0.2);
  const details = await video.evaluate((v: HTMLVideoElement) => ({
    duration: v.duration, muted: v.muted, loop: v.loop, width: v.videoWidth, inline: v.playsInline,
  }));
  expect(details.duration).toBeGreaterThanOrEqual(29.8);
  expect(details.duration).toBeLessThanOrEqual(30.2);
  expect(details).toMatchObject({ muted: true, loop: true, width: 960, inline: true });
  await page.getByRole("button", { name: "Tạm dừng video", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  const time = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
  await page.waitForTimeout(350);
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(time, 1);
  const axe = await new AxeBuilder({ page }).include("[data-testid=cinematic-hero]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Phát video", exact: true }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(time);
  // Seek near the loop boundary; verify actual playback wraps to the start.
  await video.evaluate((v: HTMLVideoElement) => { v.currentTime = v.duration - 0.35; });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 7000 }).toBeLessThan(2);
  expect(errors).toEqual([]);
  const metrics = await page.evaluate(() => {
    const timing = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return { dclMs: Math.round(timing.domContentLoadedEventEnd), loadMs: Math.round(timing.loadEventEnd) };
  });
  console.log("Cinematic desktop navigation:", metrics);
  await page.screenshot({ path: test.info().outputPath("desktop.png"), animations: "disabled" });
});

test("mobile downloads only its smaller video; links and controls remain in viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requested: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/media/cinematic/") && request.url().endsWith(".mp4")) requested.push(request.url()); });
  await page.goto(preview);
  const video = page.getByTestId("cinematic-video");
  await expect(video).toHaveAttribute("src", "/media/cinematic/concert-loop-mobile.mp4");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15000 }).toBe(640);
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.every((url) => url.endsWith("concert-loop-mobile.mp4"))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole("link", { name: "Khám phá concert" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem lịch diễn" })).toBeVisible();
  await page.getByRole("button", { name: "Tạm dừng video" }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("mobile.png"), animations: "disabled", fullPage: true });
});

test("reduced motion does not request a video; language switch remains functional", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith(".mp4")) requests.push(r.url()); });
  await page.goto(preview);
  await expect(page.getByRole("status").filter({ hasText: "Giảm chuyển động" })).toBeVisible();
  await expect(page.getByTestId("cinematic-video")).toHaveCount(0);
  await page.getByRole("button", { name: "VI — Chuyển sang tiếng Anh" }).click();
  await expect(page.getByRole("heading", { name: "The night is calling." })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Reduced motion" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("saved data mode does not request video and can be switched off", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("eventlink-low-data", "true"));
  const requests: string[] = [];
  page.on("request", (r) => { if (r.url().endsWith(".mp4")) requests.push(r.url()); });
  await page.goto(preview);
  await expect(page.getByRole("status").filter({ hasText: "Tiết kiệm dữ liệu" })).toBeVisible();
  await expect(page.getByTestId("cinematic-video")).toHaveCount(0);
  expect(requests).toEqual([]);
  await page.getByRole("button", { name: "Tiết kiệm dữ liệu", exact: true }).click();
  await expect(page.getByTestId("cinematic-video")).toBeAttached();
});

test("failed video falls back to poster, keeps links usable, retries on demand", async ({ page }) => {
  await page.route(videos, (route) => route.abort("failed"));
  await page.goto(preview);
  await expect(page.getByRole("status").filter({ hasText: "Không tải được video" })).toBeVisible();
  await expect(page.getByTestId("cinematic-video")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Đêm nhạc đang gọi." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Khám phá concert" })).toHaveAttribute("href", "/concerts");
  await page.unroute(videos);
  await page.getByRole("button", { name: "Thử tải lại video" }).click();
  await expect.poll(() => page.getByTestId("cinematic-video").evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 15000 }).toBeGreaterThan(0.2);
});
