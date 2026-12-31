import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fixture, now } from "./personalization-fixture";

const pair = [
  { ...fixture("show-1"), venue: "First hall", endsAt: "2027-01-02T13:00:00Z" },
  {
    ...fixture("show-2"),
    venue: "Second hall",
    startsAt: "2027-01-02T14:00:00Z",
    endsAt: "2027-01-02T15:00:00Z",
  },
];
async function mock(page: Page, records: ReturnType<typeof fixture>[] = pair) {
  await page.clock.setFixedTime(new Date(now));
  let calls = 0,
    reads = 0;
  await page.route("**/api/assistant", (r) => {
    calls++;
    return r.fulfill({
      status: 503,
      json: {
        ok: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "TEST" },
      },
    });
  });
  await page.route("**/api/catalog/events?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const events = q.get("freeOnly") === "true" ? [] : records;
    return r.fulfill({
      json: {
        ok: true,
        data: {
          events,
          evidence: [],
          persistedEventIds: events.map((e) => e.id),
          freshness: { checkedAt: now, stale: true },
          warnings: [],
          nextCursor: null,
        },
      },
    });
  });
  await page.route("**/api/events/show-*", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: { event: records.find((e) => r.request().url().endsWith(e.id)) },
      },
    }),
  );
  await page.route("**/api/watchlist", (r) => {
    reads++;
    expect(r.request().method()).toBe("GET");
    return r.fulfill({
      json: {
        ok: true,
        data: {
          watches: pair.map((e, i) => ({
            id: "w" + i,
            eventId: e.id,
            enabled: i === 1,
            eventTitle: e.title,
            lastCheckedAt: null,
            nextCheckAt: null,
            status: "UNKNOWN",
            changes: [],
            evidence: [],
          })),
        },
      },
    });
  });
  await page.goto("/assistant");
  return () => ({ calls, reads });
}
async function send(page: Page, text: string) {
  const answers = page.locator(".answer-text");
  const count = await answers.count();
  await page.locator("#message").fill(text);
  await page.locator(".send-button").click();
  await expect(answers).toHaveCount(count + 1);
  return answers.last();
}

test("catalog before AI, follow-up selects correct ID, reset and consent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const count = await mock(page);
  await send(page, "Cuối tuần này hn có concert nào?");
  await expect(page.locator(".chat-turn article")).toHaveCount(2);
  await expect(await send(page, "Cái thứ hai diễn ở đâu?")).toContainText(
    "Second hall",
  );
  await expect(
    await send(page, "Còn bao nhiêu ngày nữa tới sự kiện đó?"),
  ).toContainText("Còn 1 ngày");
  await expect(await send(page, "Xóa theo dõi")).toContainText(
    "Chưa thay đổi gì",
  );
  expect(count()).toEqual({ calls: 0, reads: 0 });
  await page.getByRole("button", { name: "Xóa hội thoại" }).click();
  await expect(await send(page, "Cái thứ hai diễn ở đâu?")).toContainText(
    "Chọn số",
  );
  await page
    .getByRole("button", { name: "Dùng lịch theo dõi", exact: true })
    .click();
  await expect(page.locator(".chat-turn article")).toHaveCount(1);
  await expect(page.locator(".chat-turn article")).toContainText("Second hall");
  expect(count()).toEqual({ calls: 0, reads: 1 });
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("eventlink-retrieved-events-v1"),
    ),
  ).toBeNull();
});
test("compare, plan for two, explicit estimates and Planner handoff", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const count = await mock(page);
  await send(page, "concert Hà Nội");
  await send(page, "So sánh 2 sự kiện");
  await expect(page.locator(".chat-turn").last()).toContainText("Thiếu tọa độ");
  await send(page, "Lập kế hoạch đi chơi cho hai người");
  await page.getByLabel("Đi lại (VND)").fill("10000");
  await page.getByLabel("Ăn uống (VND)").fill("30000");
  await expect(page.locator(".chat-turn").last()).toContainText("440.000");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const scan = await new AxeBuilder({ page })
    .include(".chat-turn")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
  await page
    .getByRole("link", { name: "Chuyển dự toán nhóm sang Ngân sách" })
    .click();
  await page
    .getByRole("button", { name: "Điền dự toán nhóm từ Trợ lý" })
    .click();
  expect(
    await page
      .locator(".planner-form input")
      .evaluateAll((input) => input.map((e) => (e as HTMLInputElement).value)),
  ).toEqual(expect.arrayContaining(["360000", "20000", "60000"]));
  expect(count()).toEqual({ calls: 0, reads: 0 });
});

test("English countdown uses singular for one day", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  const count = await mock(page);
  await send(page, "concert Hà Nội");
  await expect(page.locator(".chat-turn article")).toHaveCount(2);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  const answer = await send(page, "How many days until the second event?");
  await expect(answer).toContainText("Second hall");
  await expect(answer).toContainText("1 day left");
  await page.getByRole("button", { name: /Switch to Vietnamese/ }).click();
  const vi = await send(page, "Còn bao nhiêu ngày nữa tới sự kiện đó?");
  await expect(vi).toContainText("Second hall");
  await expect(vi).toContainText("Còn 1 ngày");
  expect(count()).toEqual({ calls: 0, reads: 0 });
});

test("persisted Quảng Ninh schedule answers a venue follow-up without AI or ticket claims", async ({
  page,
}) => {
  const show = fixture("show-ha-long");
  const source = "https://example.test/news/countdown";
  const count = await mock(page, [
    {
      ...show,
      city: "Hạ Long",
      venue: "Quảng trường 30/10",
      officialUrl: null,
      offers: [],
      accessibility: { status: "unknown", details: null, evidenceIds: [] },
      evidence: [{ ...show.evidence[0], sourceType: "secondary", url: source }],
    },
    pair[1],
  ]);
  await send(page, "Quảng Ninh có concert nào?");
  const card = page.locator(".chat-turn article");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Hạ Long");
  await expect(card).toContainText("Chưa xác minh giá");
  await expect(card).toContainText("Lịch từ báo chí · chưa xác nhận vé");
  await expect(card.getByRole("link", { name: /Nguồn lịch/ })).toHaveAttribute(
    "href",
    source,
  );
  await expect(await send(page, "Cái đầu tiên diễn ở đâu?")).toContainText(
    "Quảng trường 30/10",
  );
  expect(count()).toEqual({ calls: 0, reads: 0 });
});

test("Sprint 7 compares local picks, copies the real reply and keeps the selected ID", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const count = await mock(page);
  const answer = await send(page, "Cuối tuần này hn có concert nào?");
  await page.getByText("So sánh sự kiện (2)").click();
  await expect(page.locator(".compare-events section")).toHaveCount(2);
  await expect(page.locator(".compare-events")).toContainText("Second hall");
  await page.getByRole("button", { name: "Sao chép câu trả lời" }).click();
  await expect(page.getByRole("button", { name: "Đã sao chép" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await answer.textContent(),
  );
  const links = page.locator(".event-routes").nth(1);
  await expect(links.locator("a").first()).toHaveAttribute(
    "href",
    "/map?eventId=" + pair[1].id,
  );
  await expect(links.locator("a").last()).toHaveAttribute(
    "href",
    "/planner?eventId=" + pair[1].id,
  );
  expect(count()).toEqual({ calls: 0, reads: 0 });
});
