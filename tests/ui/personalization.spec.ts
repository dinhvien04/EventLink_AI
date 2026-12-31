import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture, now, observed } from "./personalization-fixture";

const key = "eventlink.personalization.v1";
const events = ["one", "two", "three", "four", "five"].map(fixture);
const answer = {
  answer: "TEST FIXTURE answer",
  events,
  evidence: [],
  warnings: [],
  persistedEventIds: events.map((e) => e.id),
  suggestedActions: [],
  toolTrace: [],
};
const catalog = {
  events,
  evidence: [],
  persistedEventIds: events.map((e) => e.id),
  freshness: { checkedAt: observed, stale: true },
  warnings: [],
  nextCursor: null,
};
async function open(page: Page, path = "/assistant") {
  await page.clock.setFixedTime(new Date(now));
  await page.goto(path);
  await page
    .getByRole("button", { name: "Gợi ý cho tôi", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("mobile home picker, real request shape, opt-in, watch consent, edit and delete", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: unknown[] = [];
  const watches: unknown[] = [];
  // Four local picks leave one slot for the AI supplement. Full pages skip inference.
  await page.route("**/api/catalog/events?*", (r) =>
    r.fulfill({ json: { ok: true, data: {...catalog,events:events.slice(0,4)} } }),
  );
  await page.route("**/api/assistant", (r) => {
    requests.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true, data: answer } });
  });
  await page.route("**/api/watchlist", (r) => {
    if (r.request().method() !== "POST")
      return r.fulfill({ json: { ok: true, data: { watches: [] } } });
    watches.push(r.request().postDataJSON());
    return r.fulfill({
      json: {
        ok: true,
        data: {
          watch: {
            id: "fixture-watch",
            eventId: "one",
            eventTitle: events[0].title,
            enabled: true,
            lastCheckedAt: null,
            nextCheckAt: null,
            changes: [],
            evidence: [],
            status: "UNKNOWN",
          },
        },
      },
    });
  });
  const panel = await open(page, "/");
  await expect(page).toHaveURL(/\/$/);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  const axe = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await panel.getByLabel("Thành phố").fill("Hanoi");
  await panel.getByLabel(/Thời gian rảnh/).selectOption("weekend");
  await panel.getByRole("button", { name: "Âm nhạc" }).click();
  await panel.getByLabel("Loại vé").selectOption("paid");
  await panel.getByLabel(/Giá vé tối đa/).fill("100000");
  await panel.getByLabel("Nhu cầu tiếp cận").selectOption("wheelchair");
  await expect(panel.getByRole("checkbox")).not.toBeChecked();
  await panel.getByRole("checkbox").check();
  await panel.getByText("Tìm gợi ý").click();
  const cards = panel.getByRole("article");
  await expect(cards).toHaveCount(5);
  expect(requests).toEqual([
    {
      message: expect.any(String),
      locale: "vi",
      history: [],
      constraints: {
        locale: "vi",
        city: "Hanoi",
        categories: ["concert"],
        maxBudget: 100000,
        dateFrom: "2027-01-02",
        dateTo: "2027-01-03",
      },
    },
  ]);
  const card = cards.first();
  await expect(card).toContainText("trong ngân sách");
  await expect(card).toContainText("90.000");
  await expect(card.getByRole("link", { name: /Nguồn/ })).toHaveAttribute(
    "href",
    "https://example.test/event",
  );
  await expect(card.getByText("Chi tiết")).toHaveAttribute(
    "href",
    "/events/one",
  );
  await expect(card.getByText("Lập ngân sách")).toHaveAttribute(
    "href",
    "/planner?eventId=one",
  );
  await card.getByText("Theo dõi", { exact: true }).click();
  expect(watches).toEqual([]);
  await card.getByText("Đồng ý lưu theo dõi").click();
  await expect(card.getByText("Đang theo dõi")).toBeVisible();
  expect(watches).toEqual([{ eventId: "one", consent: true }]);
  await page.keyboard.press("Escape");
  await expect(panel).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "Gợi ý cho tôi" }),
  ).toBeFocused();
  await page.goto("/assistant");
  await page.getByRole("button", { name: "Gợi ý cho tôi" }).click();
  await expect(panel.getByLabel("Thành phố")).toHaveValue("Hanoi");
  await panel.getByText("Xóa sở thích").click();
  await expect(panel.getByLabel("Thành phố")).toHaveValue("");
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
});

test("English AI failure falls back through sparse pages, skips expired and missing data", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(now));
  let pages = 0;
  await page.route("**/api/assistant", (r) =>
    r.fulfill({
      status: 503,
      json: { ok: false, error: { code: "SERVICE_UNAVAILABLE" } },
    }),
  );
  await page.route("**/api/catalog/events?*", (r) => {
    const params = new URL(r.request().url()).searchParams;
    expect(params.get("locale")).toBe("en");
    pages++;
    const data =
      params.get("cursor") === "fixture"
        ? {
            ...catalog,
            events: [
              { ...fixture("no-price"), offers: [], venue: null },
              { ...fixture("expired"), startsAt: observed, endsAt: now },
              { ...fixture("no-date"), startsAt: null },
              ...events.slice(0, 2),
              events[0],
            ],
          }
        : { ...catalog, events: [], nextCursor: "fixture" };
    return r.fulfill({ json: { ok: true, data } });
  });
  await page.goto("/assistant");
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await page.getByRole("button", { name: "Find my event" }).click();
  const panel = page.getByRole("dialog");
  await panel.getByText("Show matches").click();
  await expect(panel.getByRole("article")).toHaveCount(3);
  await expect(panel).toContainText("AI unavailable");
  await expect(panel).toContainText("Price unknown");
  await expect(panel).toContainText("Venue unknown");
  await expect(panel).not.toContainText("expired");
  expect(pages).toBe(2);
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  await panel.getByText("Plan costs").first().click();
  await expect(page).toHaveURL(/planner\?eventId=no-price/);
  await expect(page.getByText(/TEST FIXTURE no-price/)).toBeVisible();
});

test("ask about a pick drafts a question without sending or leaking preferences into chat history", async ({
  page,
}) => {
  const messages: { message: string; history: unknown[] }[] = [];
  await page.route("**/api/assistant", (r) => {
    messages.push(r.request().postDataJSON());
    return r.fulfill({
      json: {
        ok: true,
        data:
          messages.length === 1
            ? answer
            : {
                ...answer,
                events: [
                  { ...fixture("expired"), startsAt: observed, endsAt: now },
                ],
                suggestedActions: [
                  {
                    type: "view_event",
                    label: "TEST FIXTURE expired action",
                    eventId: "expired",
                  },
                ],
              },
      },
    });
  });
  const panel = await open(page);
  await panel.getByText("Tìm gợi ý").click();
  await panel.getByText("Hỏi thêm", { exact: true }).first().click();
  const input = page.getByRole("textbox", { name: "Tin nhắn cho AI" });
  await expect(input).toHaveValue(/TEST FIXTURE one/);
  expect(messages).toHaveLength(1);
  const send = page.getByRole("button", { name: "Gửi", exact: true });
  await send.click();
  await expect(page.locator(".answer-text")).toHaveCount(1);
  await input.fill("TEST FIXTURE follow up");
  await send.click();
  await expect(page.locator(".answer-text")).toHaveCount(2);
  await expect(page.locator(".chat-events")).toHaveCount(0);
  await expect(page.getByText(/TEST FIXTURE expired/)).toHaveCount(0);
  expect(messages[1].history).toEqual([]);
  expect(messages[2].history).toEqual([
    { role: "user", content: messages[1].message },
    { role: "assistant", content: answer.answer },
  ]);
  await page.getByRole("button", { name: "Xóa hội thoại" }).click();
  await expect(page.locator(".answer-text")).toHaveCount(0);
});

test("chat quota error opens catalog without retrying AI and workspace erasure clears only saved filters", async ({
  page,
}) => {
  let calls = 0;
  await page.clock.setFixedTime(new Date(now));
  await page.route("**/api/assistant", (r) => {
    calls++;
    return r.fulfill({
      status: 429,
      json: { ok: false, error: { code: "QUOTA_EXCEEDED" } },
    });
  });
  await page.route("**/api/catalog/events?*", (r) =>
    r.fulfill({ json: { ok: true, data: catalog } }),
  );
  await page.route("**/api/impact/workspace", (r) =>
    r.fulfill({ json: { ok: true, data: { deleted: true } } }),
  );
  await page.goto("/assistant");
  await page.evaluate(() => localStorage.setItem("fixture-unrelated", "keep"));
  await page.getByRole("button", { name: "Workshop miễn phí" }).click();
  await page.getByRole("button", { name: "Lọc trong danh mục" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByText("Tìm gợi ý").click();
  await expect(dialog.getByRole("article")).toHaveCount(5);
  expect(calls).toBe(1);
  await dialog.getByRole("button", { name: "Đóng" }).click();
  expect(
    await page.evaluate((k) => localStorage.getItem(k), key),
  ).not.toBeNull();
  await page
    .getByRole("button", { name: "Quyền riêng tư", exact: true })
    .click();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(
    page.getByRole("dialog", { name: "Đã xóa không gian làm việc" }),
  ).toBeVisible();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  expect(
    await page.evaluate(() => localStorage.getItem("fixture-unrelated")),
  ).toBe("keep");
});
