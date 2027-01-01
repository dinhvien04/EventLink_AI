import { expect, test, type Page } from "@playwright/test";
import type {
  Event,
  VerifyTicketResponse,
} from "../../src/contracts/eventlink";

// Synthetic schedules using the two public QA identifiers. No production requests.
const bachThuan = "event_1f7fce6320b1b83afb141249";
const dongNai = "event_d94500479b6a12a60cf187d7";
const source = "https://example.test/schedule";
// Keep verification fixtures before showtime, including after the calendar year rolls over.
const verificationTime = new Date("2026-12-31T07:30:00.000Z");
const checkedAt = new Date(verificationTime.getTime() - 10000).toISOString();
function schedule(id: string): Event {
  return {
    id,
    title: "TEST FIXTURE – Schedule",
    category: id === bachThuan ? "culture" : "concert",
    organizer: null,
    startsAt: "2026-12-31T08:30:00.000Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    venue: "Test stage",
    city: null,
    country: "VN",
    officialUrl: id === bachThuan ? source : null,
    offers: [],
    accessibility: { status: "unknown", details: null, evidenceIds: [] },
    evidence: [
      {
        id: "fixture",
        url: source,
        title: "TEST FIXTURE",
        sourceType: id === bachThuan ? "official_organizer" : "secondary",
        claim: "event_identity",
        retrievedAt: checkedAt,
        limitations: null,
        excerpt:
          "name=Test; startsAt=2026-12-31T08:30:00.000Z; venue=Test stage",
      },
    ],
  };
}
async function detail(
  page: Page,
  event: Event,
  reply: VerifyTicketResponse | number,
) {
  await page.clock.setFixedTime(verificationTime);
  await page.route("**/api/events/" + event.id, (r) =>
    r.fulfill({ json: { ok: true, data: { event } } }),
  );
  let calls = 0;
  await page.route("**/api/events/verify", (r) => {
    calls++;
    expect(r.request().postDataJSON().eventId).toBe(event.id);
    return typeof reply === "number"
      ? r.fulfill({
          status: reply,
          json: {
            ok: false,
            error: {
              code:
                reply === 400
                  ? "BAD_REQUEST"
                  : reply === 429
                    ? "RATE_LIMITED"
                    : "SERVICE_UNAVAILABLE",
              message: "TEST FIXTURE",
            },
          },
        })
      : r.fulfill({ json: { ok: true, data: reply } });
  });
  await page.goto("/events/" + event.id);
  await page.getByRole("button", { name: "Xác minh lại" }).click();
  return () => calls;
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
for (const width of [320, 390, 768, 1440]) {
  test("A01 schedule only at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const event = schedule(
      width === 390 || width === 1440 ? bachThuan : dongNai,
    );
    const count = await detail(page, event, {
      status: "UNKNOWN",
      checkedAt: null,
      evidence: [],
      warnings: ["TICKET_VERIFICATION_UNAVAILABLE"],
    });
    await expect(
      page.getByRole("link", { name: "Xem nguồn lịch sự kiện" }),
    ).toHaveAttribute("href", source);
    await expect(
      page.getByRole("button", { name: /Xác minh lại|Thử lại/ }),
    ).toHaveCount(0);
    await expect(page.getByText("Đã xác minh còn vé")).toHaveCount(0);
    await fits(page);
    await page.locator(".language-button").click();
    await expect(
      page.getByRole("link", { name: "View schedule source" }),
    ).toHaveAttribute("href", source);
    await expect(
      page.getByText(/TICKET_VERIFICATION_UNAVAILABLE|Availability verified/),
    ).toHaveCount(0);
    await fits(page);
    expect(count()).toBe(1);
  });
}

for (const [code, message] of [
  [400, "Tham chiếu vé không hợp lệ"],
  [429, "giới hạn"],
  [503, "Dịch vụ xác minh vé đang gián đoạn"],
] as const) {
  test("A01 verification HTTP " + code, async ({ page }) => {
    const count = await detail(page, schedule(dongNai), code);
    await expect(
      page.getByRole("alert").filter({ hasText: message }),
    ).toBeVisible();
    if (code === 503)
      await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(
      page.getByRole("button", { name: /Thử lại|Xác minh lại/ }),
    ).toHaveCount(0);
    expect(count()).toBe(code === 503 ? 2 : 1);
  });
}

test("A01 a current seller with ticket evidence can still verify", async ({
  page,
}) => {
  const event = schedule(dongNai);
  const evidence = [
    {
      ...event.evidence[0],
      sourceType: "authorized_seller" as const,
      claim: "ticket_status",
      url: "https://example.test/tickets",
      excerpt: null,
    },
  ];
  await detail(
    page,
    { ...event, evidence, officialUrl: evidence[0].url },
    {
      status: "AVAILABLE_VERIFIED",
      checkedAt,
      evidence,
      warnings: [],
    },
  );
  await expect(page.locator(".verification-result")).toContainText(
    "Đã xác minh còn vé",
  );
});

test("A02 preserves the draft and offers direct search without disclosing it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route("**/api/assistant", (r) =>
    r.fulfill({
      status: 503,
      json: {
        ok: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
      },
    }),
  );
  await page.goto("/assistant");
  const box = page.getByRole("textbox", { name: "Tin nhắn cho AI" });
  await box.fill("Tìm hội chợ việc làm tại Hà Nội");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Tìm sự kiện trực tiếp" }),
  ).toHaveAttribute("href", "/");
  await expect(box).toHaveValue("Tìm hội chợ việc làm tại Hà Nội");
  await expect(page.locator(".assistant-bubble")).toHaveCount(0);
  await fits(page);
  await page.locator(".language-button").click();
  await page.getByRole("link", { name: "Search events directly" }).click();
  await expect(page).toHaveURL("/");
});

test("A03 filtered empty is not a sync failure and can be cleared", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/concerts?*", (r) => {
    const filtered = new URL(r.request().url()).searchParams.has("keyword");
    return r.fulfill({
      json: {
        ok: true,
        data: {
          items: filtered
            ? []
            : [
                {
                  event: {
                    ...schedule(dongNai),
                    startsAt: new Date(Date.now() + 86400000).toISOString(),
                  },
                  lastSyncedAt: null,
                },
              ],
          nextCursor: null,
          lastSuccessfulSyncAt: null,
        },
      },
    });
  });
  await page.goto("/concerts");
  await expect(
    page.getByRole("heading", { name: schedule(dongNai).title }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Nghệ sĩ hoặc tên concert" })
    .fill("not-listed");
  await page.getByRole("button", { name: "Lọc concert" }).click();
  await expect(
    page.getByRole("heading", { name: "Không có concert phù hợp" }),
  ).toBeVisible();
  await expect(
    page.getByText("Chưa ghi nhận nguồn đồng bộ thành công"),
  ).toHaveCount(0);
  await page.locator(".language-button").click();
  await page
    .getByRole("region", { name: "Concert results" })
    .getByRole("button", { name: "Clear filters" })
    .click();
  await expect(
    page.getByRole("heading", { name: schedule(dongNai).title }),
  ).toBeVisible();
  await fits(page);
});

test("A04 localizes category and evidence without exposing machine fields", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await detail(page, schedule(bachThuan), {
    status: "UNKNOWN",
    checkedAt: null,
    evidence: [],
    warnings: ["TICKET_VERIFICATION_UNAVAILABLE"],
  });
  await expect(page.locator(".detail-hero")).toContainText("Văn hóa");
  const card = page.locator(".source-card").first();
  await expect(card).toContainText("Thông tin sự kiện");
  await expect(card).toContainText("15:30");
  await expect(card.getByRole("link")).toHaveAttribute("href", source);
  await page.locator(".language-button").click();
  await expect(page.locator(".detail-hero")).toContainText("Culture");
  await expect(card).toContainText("Event details");
  await expect(card).not.toContainText(/event_identity|startsAt=|08:30:00/);
  await fits(page);
});

for (const path of ["/", "/concerts"])
  test(
    "A05 invalid range updates on locale switch, same day allowed " + path,
    async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 });
      const discover = path === "/";
      const api = discover ? "**/api/events/search" : "**/api/concerts?*";
      const data = discover
        ? {
            events: [],
            evidence: [],
            warnings: [],
            freshness: { checkedAt: null, stale: false },
          }
        : { items: [], nextCursor: null, lastSuccessfulSyncAt: null };
      await page.route(api, (r) => r.fulfill({ json: { ok: true, data } }));
      await page.goto(path);
      if (discover)
        await page.getByRole("button", { name: "Bộ lọc nâng cao" }).click();
      await page.locator('input[type="date"]').first().fill("2027-01-02");
      await page.locator('input[type="date"]').last().fill("2027-01-01");
      const submit = page.locator('main form button[type="submit"]');
      await submit.click();
      await expect(page.locator(".form-error")).toContainText("Ngày kết thúc");
      await page.locator(".language-button").click();
      await expect(page.locator(".form-error")).toContainText(
        "End date must be on or after",
      );
      await page.locator('input[type="date"]').last().fill("2027-01-02");
      const request = page.waitForRequest((r) =>
        discover
          ? r.url().endsWith("/api/events/search")
          : r.url().includes("from=2027-01-02"),
      );
      await submit.click();
      await request;
      await expect(page.locator(".form-error")).toHaveCount(0);
    },
  );

test("A06 search returns to all events in both languages", async ({ page }) => {
  const data = {
    events: [],
    evidence: [],
    warnings: [],
    freshness: { checkedAt: null, stale: false },
    nextCursor: null,
  };
  await page.route("**/api/catalog/events?*", (r) =>
    r.fulfill({ json: { ok: true, data } }),
  );
  await page.route("**/api/events/search", (r) =>
    r.fulfill({ json: { ok: true, data } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Quay lại danh mục sự kiện" }),
  ).toBeVisible();
  await page.locator(".language-button").click();
  await page.getByRole("button", { name: "Back to event catalog" }).click();
  await expect(
    page.getByRole("heading", { name: "Events in the catalog", exact: true }),
  ).toBeVisible();
});
for (const width of [390, 768])
  test("A07 Escape returns focus at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/assistant");
    const toggle = page.getByRole("button", { name: "Mở menu" });
    await toggle.click();
    await page.getByRole("navigation").getByRole("link").first().focus();
    await page.keyboard.press("Escape");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
