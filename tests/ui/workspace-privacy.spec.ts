import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type {
  Event,
  WatchNotification,
  WatchRecord,
} from "../../src/contracts/eventlink";

const cacheKey = "eventlink-retrieved-events-v1";
const ts = "2026-12-28T04:30:00Z";
const event: Event = {
  id: "fixture-private-event",
  title: "TEST FIXTURE – event",
  category: "education",
  organizer: null,
  startsAt: null,
  endsAt: null,
  timezone: null,
  venue: null,
  city: null,
  country: null,
  officialUrl: null,
  offers: [],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [],
};
const watch: WatchRecord = {
  id: "fixture-watch",
  eventId: event.id,
  eventTitle: event.title,
  enabled: true,
  lastCheckedAt: null,
  nextCheckAt: null,
  status: "UNKNOWN",
  changes: [],
  evidence: [],
};
const notification: WatchNotification = {
  id: "fixture-notification",
  watchId: watch.id,
  title: "TEST FIXTURE – unread notice",
  kind: "status",
  oldValue: null,
  newValue: "UNKNOWN",
  observedAt: ts,
  createdAt: ts,
  readAt: null,
  evidence: [],
  channel: "in_app",
  deliveryStatus: "stored",
};
async function seedCache(page: Page) {
  await page.evaluate(
    ({ key, event }) => sessionStorage.setItem(key, JSON.stringify([event])),
    { key: cacheKey, event },
  );
}
async function openPrivacy(page: Page) {
  await page
    .getByRole("button", { name: "Quyền riêng tư", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Xóa không gian làm việc?" });
  await expect(dialog).toBeVisible();
  return dialog;
}
test("mobile privacy dialog in both languages: consent, Escape/cancel, keyboard and axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let deletes = 0;
  await page.route("**/api/impact/workspace", (r) => {
    deletes++;
    return r.fulfill({ json: { ok: true, data: { deleted: true } } });
  });
  await page.goto("/assistant");
  await seedCache(page);
  await page
    .getByRole("textbox", { name: "Tin nhắn cho AI" })
    .fill("TEST FIXTURE draft");
  const dialog = await openPrivacy(page);
  await expect(
    dialog.getByRole("button", { name: "Xóa vĩnh viễn" }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "Hủy", exact: true }),
  ).toBeFocused();
  await dialog.getByRole("checkbox").check();
  await expect(
    dialog.getByRole("button", { name: "Xóa vĩnh viễn" }),
  ).toBeEnabled();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Quyền riêng tư", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("textbox", { name: "Tin nhắn cho AI" }),
  ).toHaveValue("TEST FIXTURE draft");
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).not.toBeNull();
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await page.getByRole("button", { name: "Workspace privacy" }).click();
  const english = page.getByRole("dialog", { name: "Erase workspace?" });
  await expect(
    english.getByText("This does not erase the public event catalog", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    english.getByRole("button", { name: "Erase permanently" }),
  ).toBeDisabled();
  await english.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(deletes).toBe(0);
});

test("erasure failure and malformed confirmation preserve local data; retry clears only on verified success", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/impact/workspace", async (r) => {
    expect(r.request().method()).toBe("DELETE");
    expect(r.request().postDataJSON()).toEqual({ consent: true });
    calls++;
    if (calls === 1)
      return r.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
        },
      });
    if (calls === 2)
      return r.fulfill({ json: { ok: true, data: { deleted: false } } });
    return r.fulfill({ json: { ok: true, data: { deleted: true } } });
  });
  await page.goto("/assistant");
  await seedCache(page);
  await page.evaluate(() => localStorage.setItem("eventlink-low-data", "true"));
  await page
    .getByRole("textbox", { name: "Tin nhắn cho AI" })
    .fill("TEST FIXTURE draft");
  const dialog = await openPrivacy(page);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(dialog.locator(".notice.error")).toBeVisible();
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).not.toBeNull();
  expect(await page.locator("#message").inputValue()).toBe(
    "TEST FIXTURE draft",
  );
  await dialog.getByRole("button", { name: "Thử xóa lại" }).click();
  await expect(dialog.locator(".notice.error")).toContainText(
    "hợp đồng dữ liệu",
  );
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).not.toBeNull();
  expect(await page.locator("#message").inputValue()).toBe(
    "TEST FIXTURE draft",
  );
  await dialog.getByRole("button", { name: "Thử xóa lại" }).click();
  const success = page.getByRole("dialog", {
    name: "Đã xóa không gian làm việc",
  });
  await expect(success).toBeVisible();
  await expect(page.locator("#message")).toHaveCount(0);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).toBeNull();
  expect(
    await page.evaluate(() => localStorage.getItem("eventlink-low-data")),
  ).toBe("true");
  expect(calls).toBe(3);
  await success.getByRole("button", { name: "Về trang khám phá" }).click();
  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("heading", { name: "Cơ hội tốt. Trong tầm tay bạn." }),
  ).toBeVisible();
});

test("late assistant response cannot restore cache or UI after confirmed erasure", async ({
  page,
}) => {
  let release!: () => void;
  let requested!: () => void;
  const started = new Promise<void>((resolve) => {
    requested = resolve;
  });
  const late = new Promise<void>((resolve) => {
    release = resolve;
  });
  let finished!: () => void;
  const routeFinished = new Promise<void>((resolve) => {
    finished = resolve;
  });
  await page.route("**/api/assistant", async (r) => {
    requested();
    await late;
    // The client may have aborted; deliberately attempt to deliver the stale response anyway.
    try {
      await r.fulfill({
        json: {
          ok: true,
          data: {
            answer: "TEST FIXTURE – stale answer",
            events: [event],
            evidence: [],
            warnings: [],
            toolTrace: [],
            suggestedActions: [],
          },
        },
      });
    } catch {
      /* canceled old network request */
    }
    finished();
  });
  await page.route("**/api/impact/workspace", (r) =>
    r.fulfill({ json: { ok: true, data: { deleted: true } } }),
  );
  await page.goto("/assistant");
  await seedCache(page);
  await page
    .getByRole("textbox", { name: "Tin nhắn cho AI" })
    .fill("TEST FIXTURE question");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await started;
  const dialog = await openPrivacy(page);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  const success = page.getByRole("dialog", {
    name: "Đã xóa không gian làm việc",
  });
  await expect(success).toBeVisible();
  release();
  await routeFinished;
  await expect(page.locator(".assistant-bubble")).toHaveCount(0);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).toBeNull();
  await success.getByRole("button", { name: "Về trang khám phá" }).click();
  await expect(page).toHaveURL("/");
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), cacheKey),
  ).toBeNull();
});

test("watchlist read state updates only on matching PATCH confirmation and can retry failure", async ({
  page,
}) => {
  let calls = 0;
  let readAt: string | null = null;
  await page.route("**/api/watchlist", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          watches: [watch],
          notifications: [
            { ...notification, readAt },
            {
              ...notification,
              id: "fixture-read",
              title: "TEST FIXTURE – already read",
              readAt: ts,
            },
          ],
        },
      },
    }),
  );
  await page.route("**/api/watchlist/notifications", async (r) => {
    expect(r.request().method()).toBe("PATCH");
    expect(r.request().postDataJSON()).toEqual({ id: notification.id });
    calls++;
    if (calls === 1)
      return r.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
        },
      });
    if (calls === 2)
      return r.fulfill({
        json: { ok: true, data: { notification: { id: "wrong", readAt: ts } } },
      });
    readAt = ts;
    return r.fulfill({
      json: {
        ok: true,
        data: { notification: { id: notification.id, readAt } },
      },
    });
  });
  await page.goto("/watchlist");
  const inbox = page.locator("section.panel").filter({
    has: page.getByRole("heading", { name: "Thông báo trong ứng dụng" }),
  });
  await expect(inbox.getByText("1 chưa đọc", { exact: true })).toBeVisible();
  const row = inbox
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: notification.title }) });
  const button = row.getByRole("button", {
    name: "Đánh dấu đã đọc: " + notification.title,
  });
  await button.click();
  await expect(row.locator(".notice.error")).toBeVisible();
  await expect(row.getByText("Chưa đọc", { exact: true })).toBeVisible();
  await button.click();
  await expect(row.locator(".notice.error")).toContainText("hợp đồng dữ liệu");
  await expect(row.getByText("Chưa đọc", { exact: true })).toBeVisible();
  await button.click();
  await expect(row.getByText("Đã đọc", { exact: true })).toBeVisible();
  await expect(row.getByText("Đọc lúc:", { exact: false })).toBeVisible();
  await expect(button).toHaveCount(0);
  await expect(inbox.getByText("0 chưa đọc", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Làm mới", exact: true }).click();
  await expect(inbox.getByText("0 chưa đọc", { exact: true })).toBeVisible();
  expect(calls).toBe(3);
});

test("erase watchlist without reloading private workspace while confirmation is pending or complete", async ({
  page,
}) => {
  let loads = 0;
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/watchlist", (r) => {
    loads++;
    return r.fulfill({
      json: {
        ok: true,
        data: { watches: [watch], notifications: [notification] },
      },
    });
  });
  await page.route("**/api/impact/workspace", async (r) => {
    await wait;
    return r.fulfill({ json: { ok: true, data: { deleted: true } } });
  });
  await page.goto("/watchlist");
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  const dialog = await openPrivacy(page);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(
    dialog.getByRole("button", { name: "Hủy", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(page.locator(".watch-card")).toHaveCount(1);
  release();
  const success = page.getByRole("dialog", {
    name: "Đã xóa không gian làm việc",
  });
  await expect(success).toBeVisible();
  await expect(page.locator(".watch-card")).toHaveCount(0);
  expect(loads).toBe(1);
  await success.getByRole("button", { name: "Về trang khám phá" }).click();
  await expect(page).toHaveURL("/");
  expect(loads).toBe(1);
});

test("watch pause/resume requires individual consent; pending, failed and mismatched response keep old state; notifications survive", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let calls = 0,
    enabled = true;
  let release!: () => void;
  const pending = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/api/watchlist", async (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: {
          ok: true,
          data: {
            watches: [{ ...watch, enabled }],
            notifications: [notification],
          },
        },
      });
    expect(r.request().method()).toBe("PATCH");
    calls++;
    const body = r.request().postDataJSON();
    expect(body).toEqual({ id: watch.id, enabled: calls === 4, consent: true });
    if (calls === 1) {
      await pending;
      return r.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
        },
      });
    }
    if (calls === 2)
      return r.fulfill({
        json: {
          ok: true,
          data: { watch: { ...watch, enabled: false, id: "other" } },
        },
      });
    enabled = body.enabled;
    return r.fulfill({
      json: { ok: true, data: { watch: { ...watch, enabled } } },
    });
  });
  await page.goto("/watchlist");
  const card = page.locator(".watch-card");
  await expect(card.getByText("Đang theo dõi", { exact: true })).toBeVisible();
  const pause = card.getByRole("button", { name: "Tạm dừng", exact: true });
  await pause.focus();
  await page.keyboard.press("Enter");
  const confirm = card.getByRole("button", { name: "Xác nhận tạm dừng" });
  await expect(confirm).toBeDisabled();
  expect(calls).toBe(0);
  await card.getByRole("checkbox").check();
  await confirm.click();
  await expect(card.getByText("Đang chờ xác nhận từ máy chủ…")).toBeVisible();
  await expect(card.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
  await expect(pause).toBeDisabled();
  await expect(
    card.getByRole("button", { name: "Bỏ theo dõi" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Làm mới", exact: true }),
  ).toBeDisabled();
  await expect(card.getByText("Đang theo dõi", { exact: true })).toBeVisible();
  release();
  await expect(card.locator(".notice.error")).toBeVisible();
  await expect(card.getByText("Đang theo dõi", { exact: true })).toBeVisible();
  const retry = card.getByRole("button", { name: "Thử lại thay đổi" });
  await retry.click();
  await expect(card.locator(".notice.error")).toContainText("hợp đồng dữ liệu");
  await expect(card.getByText("Đang theo dõi", { exact: true })).toBeVisible();
  await retry.click();
  await expect(
    card.locator(".status-badge").filter({ hasText: "Đã tạm dừng" }),
  ).toBeVisible();
  await expect(page.getByText("1 chưa đọc", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await card.getByRole("button", { name: "Resume watch" }).click();
  await expect(
    card.getByRole("button", { name: "Confirm resume" }),
  ).toBeDisabled();
  await card
    .getByRole("checkbox", { name: "I consent to resume monitoring." })
    .check();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
  await card.getByRole("button", { name: "Confirm resume" }).click();
  await expect(card.getByText("Watching", { exact: true })).toBeVisible();
  expect(calls).toBe(4);
  await expect(page.getByText("1 unread", { exact: true })).toBeVisible();
});

test("workspace erasure aborts pending watch change and ignores late confirmation", async ({
  page,
}) => {
  let loads = 0,
    release!: () => void,
    sent!: () => void,
    finished!: () => void;
  const wait = new Promise<void>((r) => {
    release = r;
  });
  const started = new Promise<void>((r) => {
    sent = r;
  });
  const ended = new Promise<void>((r) => {
    finished = r;
  });
  await page.route("**/api/watchlist", async (r) => {
    if (r.request().method() === "GET") {
      loads++;
      return r.fulfill({
        json: {
          ok: true,
          data: { watches: [watch], notifications: [notification] },
        },
      });
    }
    expect(r.request().postDataJSON()).toEqual({
      id: watch.id,
      enabled: false,
      consent: true,
    });
    sent();
    await wait;
    try {
      await r.fulfill({
        json: { ok: true, data: { watch: { ...watch, enabled: false } } },
      });
    } catch {
      /* aborted */
    }
    finished();
  });
  await page.route("**/api/impact/workspace", (r) =>
    r.fulfill({ json: { ok: true, data: { deleted: true } } }),
  );
  await page.goto("/watchlist");
  const card = page.locator(".watch-card");
  await card.getByRole("button", { name: "Tạm dừng", exact: true }).click();
  await card.getByRole("checkbox").check();
  await card.getByRole("button", { name: "Xác nhận tạm dừng" }).click();
  await started;
  const dialog = await openPrivacy(page);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  const success = page.getByRole("dialog", {
    name: "Đã xóa không gian làm việc",
  });
  await expect(success).toBeVisible();
  release();
  await ended;
  await expect(card).toHaveCount(0);
  await expect(page.getByText(notification.title, { exact: true })).toHaveCount(
    0,
  );
  await success.getByRole("button", { name: "Về trang khám phá" }).click();
  await expect(page).toHaveURL("/");
  expect(loads).toBe(1);
});
