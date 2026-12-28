import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Event, Evidence } from "../../src/contracts/eventlink";

// Explicit synthetic fixture; injected only by Playwright, never shipped as app data.
const ev: Evidence = {
  id: "fixture-evidence",
  title: "TEST FIXTURE – organizer",
  url: "https://example.test/fixture",
  sourceType: "official_organizer",
  retrievedAt: "2027-01-01T00:00:00Z",
  claim: "TEST FIXTURE – registration open, inventory not confirmed",
  excerpt: null,
  limitations: "Test-only source",
};
const fixture: Event = {
  id: "fixture-event",
  title: "TEST FIXTURE – Workshop",
  category: "education",
  organizer: "TEST FIXTURE",
  startsAt: "2027-01-02T03:00:00Z",
  endsAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venue: "TEST FIXTURE venue",
  city: "Hà Nội",
  country: "VN",
  officialUrl: "https://example.test/fixture",
  offers: [
    {
      id: "fixture-offer",
      category: "Registration",
      priceMin: 0,
      priceMax: 0,
      currency: "VND",
      status: "ON_SALE_UNVERIFIED",
      bookingUrl: "https://example.test/fixture",
      checkedAt: "2027-01-01T00:00:00Z",
      evidenceIds: [ev.id],
      seatingType: "unknown",
    },
  ],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [ev],
};
async function mockDetail(page: Page) {
  await page.route("**/api/events/fixture-event", (r) =>
    r.fulfill({ json: { ok: true, data: { event: fixture } } }),
  );
}
test("desktop: discover, provenance and event detail with labeled fixture", async ({
  page,
}) => {
  await mockDetail(page);
  await page.route("**/api/events/search", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          events: [fixture],
          evidence: [ev],
          warnings: [],
          freshness: { checkedAt: "2027-01-01T00:00:00Z", stale: false },
        },
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: fixture.title }),
  ).toBeVisible();
  await expect(page.getByText("Đang bán · chưa xác minh còn vé")).toBeVisible();
  await page.getByRole("link", { name: "Chi tiết", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: fixture.title }),
  ).toBeVisible();
  await expect(
    page.getByText("Chưa có đủ nguồn xác minh", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bật theo dõi" }),
  ).toBeDisabled();
  await page.route("**/api/events/verify", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          status: "UNKNOWN",
          evidence: [],
          checkedAt: null,
          warnings: ["TEST FIXTURE – unable to verify"],
        },
      },
    }),
  );
  await page.getByRole("button", { name: "Xác minh lại" }).click();
  await expect(page.getByText("Một phần thông tin chưa được xác minh đầy đủ.")).toBeVisible();
  await expect(page.getByText("TEST FIXTURE – unable to verify")).toHaveCount(0);
});
test("backend unavailable, error and no fake fallback", async ({ page }) => {
  await page.route("**/api/events/search", (r) =>
    r.fulfill({ status: 503, body: "Unavailable" }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await expect(page.locator(".notice.error")).toContainText("Dịch vụ tìm kiếm đang gián đoạn");
  await page.unroute("**/api/events/search");
  await page.route("**/api/events/search", r => r.fulfill({json:{ok:true,data:{
    events:[],evidence:[],warnings:["EXA_UNAVAILABLE","NO_VERIFIABLE_EVENT_FOUND"],
    freshness:{checkedAt:null,stale:true}
  }}}));
  await page.getByRole("button",{name:"Thử lại"}).click();
  await expect(page.getByText("Chưa tìm được sự kiện có đủ thông tin xác minh")).toBeVisible();
  await expect(page.getByText("EXA_UNAVAILABLE")).toHaveCount(0);
  await expect(page.getByText("NO_VERIFIABLE_EVENT_FOUND")).toHaveCount(0);
  await expect(page.getByText("Dữ liệu có thể đã cũ. Xác minh lại trước khi đi.")).toHaveCount(0);
  await expect(page.locator(".event-card")).toHaveCount(0);
});
test("assistant returns explicit quota error; no invented assistant reply", async ({
  page,
}) => {
  await page.route("**/api/assistant", (r) =>
    r.fulfill({ status: 429, body: "Rate limited" }),
  );
  await page.goto("/assistant");
  await page
    .getByRole("textbox", { name: "Tin nhắn cho AI" })
    .fill("TEST FIXTURE question");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.locator(".notice.error")).toContainText("giới hạn");
  await expect(page.locator(".assistant-bubble")).toHaveCount(0);
});
test("mobile, language, budget unknown and impact consent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(
    page.getByRole("heading", {
      name: "Good opportunities. Within your reach.",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Budget planner", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Budget planner", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".budget-total")).toHaveText("Unknown");
  await page.getByLabel("Ticket / registration (VND)").fill("0");
  await page.getByLabel("Round-trip travel (VND)").fill("20000");
  await page.getByLabel("Other expenses (VND)").fill("0");
  await expect(page.locator(".budget-total")).toContainText("20,000");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Open Resource Impact" }).click();
  await expect(
    page.getByRole("button", { name: "Save record" }),
  ).toBeDisabled();
});
test("Discover automated axe scan and keyboard navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Bỏ qua điều hướng" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
test("watch requires explicit consent; service-confirmed records can be deleted", async ({
  page,
}) => {
  await mockDetail(page);
  const watch = {
    id: "fixture-watch",
    eventId: fixture.id,
    eventTitle: fixture.title,
    enabled: true,
    lastCheckedAt: null,
    nextCheckAt: null,
    status: "UNKNOWN",
    changes: [],
    evidence: [],
  };
  let consentBody: unknown;
  let deleted = false;
  await page.route("**/api/events/search", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          events: [fixture],
          evidence: [ev],
          warnings: [],
          freshness: { checkedAt: null, stale: false },
        },
      },
    }),
  );
  await page.route("**/api/watchlist*", async (r) => {
    if (r.request().method() === "POST") {
      consentBody = r.request().postDataJSON();
      await r.fulfill({ json: { ok: true, data: { watch } } });
    } else if (r.request().method() === "DELETE") {
      deleted = true;
      await r.fulfill({
        json: { ok: true, data: { id: watch.id, deleted: true } },
      });
    } else
      await r.fulfill({
        json: {
          ok: true,
          data: {
            watches: deleted ? [] : [watch],
            notifications: deleted
              ? []
              : [
                  {
                    id: "fixture-notification",
                    watchId: watch.id,
                    title: "TEST FIXTURE – change",
                    kind: "status",
                    oldValue: null,
                    newValue: "UNKNOWN",
                    observedAt: "2027-01-01T00:00:00Z",
                    createdAt: "2027-01-01T00:00:00Z",
                    readAt: null,
                    evidence: [],
                    channel: "in_app",
                    deliveryStatus: "stored",
                  },
                ],
          },
        },
      });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await page.getByRole("link", { name: "Chi tiết", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bật theo dõi" }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "Tôi đồng ý tạo theo dõi cho sự kiện này." })
    .check();
  await page.getByRole("button", { name: "Bật theo dõi" }).click();
  await expect(
    page.getByRole("button", { name: "Đã lưu theo dõi" }),
  ).toBeDisabled();
  expect(consentBody).toEqual({ eventId: fixture.id, consent: true });
  await page.getByRole("link", { name: "Xem danh sách theo dõi" }).click();
  await expect(
    page.getByRole("heading", { name: fixture.title }),
  ).toBeVisible();
  await expect(page.getByText("TEST FIXTURE – change")).toBeVisible();
  await expect(
    page.getByText("Đã ghi nhận trong ứng dụng", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bỏ theo dõi" }).click();
  await expect(page.getByText("Chưa có sự kiện theo dõi")).toBeVisible();
});
test("planner preserves incomplete total and data basis from fixture", async ({
  page,
}) => {
  await page.route("**/api/planner", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          items: [
            {
              label: "TEST FIXTURE – transport",
              amount: 20000,
              basis: "estimated",
              evidenceIds: [],
            },
          ],
          total: null,
          partialTotal: 20000,
          unknowns: ["TEST FIXTURE – ticket unknown"],
          remainingBudget: null,
          travelMinutes: 20,
          currency: "VND",
          comparisons: [],
          evidence: [],
          warnings: [],
        },
      },
    }),
  );
  await page.goto("/planner");
  await page.getByRole("button", { name: "Tạo kế hoạch với dịch vụ" }).click();
  await expect(page.getByText("TEST FIXTURE – ticket unknown")).toBeVisible();
  await expect(page.getByText("TEST FIXTURE – transport")).toBeVisible();
  await expect(page.locator(".basis-estimated")).toContainText("Ước tính");
  await expect(page.locator(".planner-result")).toContainText("Chưa rõ");
});
test("impact uses consent and supports server-confirmed save, edit and delete", async ({
  page,
}) => {
  let record: Record<string, unknown> | null = null;
  await page.route("**/api/impact*", async (r) => {
    const method = r.request().method();
    if (method === "GET")
      return r.fulfill({
        json: { ok: true, data: { records: record ? [record] : [] } },
      });
    if (method === "DELETE") {
      record = null;
      return r.fulfill({
        json: { ok: true, data: { id: "fixture-impact", deleted: true } },
      });
    }
    const body = r.request().postDataJSON();
    record = {
      ...body,
      id: "fixture-impact",
      recordedAt: "2027-01-01T00:00:00Z",
      costDifference: 50000,
      timeDifference: 10,
      caveats: ["TEST FIXTURE"],
    };
    return r.fulfill({ json: { ok: true, data: { record } } });
  });
  await page.goto("/impact");
  await page.getByLabel("Chi phí (VND)", { exact: true }).nth(0).fill("100000");
  await page.getByLabel("Chi phí (VND)", { exact: true }).nth(1).fill("50000");
  await expect(page.locator(".metric-card").first()).toContainText("50.000");
  await expect(
    page.getByRole("button", { name: "Lưu bản ghi" }),
  ).toBeDisabled();
  await page
    .getByRole("checkbox", {
      name: "Tôi đồng ý lưu số liệu này cho phiên của mình.",
    })
    .check();
  await page.getByRole("button", { name: "Lưu bản ghi" }).click();
  await expect(
    page.getByRole("button", { name: "Sửa", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sửa", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Chỉnh sửa bản ghi" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lưu bản ghi" }),
  ).toBeDisabled();
  await page.getByLabel("Chi phí (VND)", { exact: true }).nth(1).fill("40000");
  await page
    .getByRole("checkbox", {
      name: "Tôi đồng ý lưu số liệu này cho phiên của mình.",
    })
    .check();
  await page.getByRole("button", { name: "Lưu bản ghi" }).click();
  await expect(
    page.getByRole("heading", { name: "So sánh hai phương án" }),
  ).toBeVisible();
  expect(
    (record as unknown as { comparison: { cost: number } }).comparison.cost,
  ).toBe(40000);
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(
    page.getByText("Chưa có bản ghi", { exact: true }),
  ).toBeVisible();
});

test("assistant displays sourced recommendations and reported tool trace only", async ({
  page,
}) => {
  await mockDetail(page);
  await page.route("**/api/assistant", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          answer: "TEST FIXTURE – sourced recommendation",
          events: [fixture],
          evidence: [ev],
          toolTrace: [
            {
              name: "search_events",
              status: "completed",
              detail: "TEST FIXTURE",
            },
          ],
          suggestedActions: [
            {
              type: "view_event",
              label: "TEST FIXTURE – view event",
              eventId: fixture.id,
            },
          ],
          warnings: ["TEST FIXTURE – inventory unverified"],
        },
      },
    }),
  );
  await page.goto("/assistant");
  await page
    .getByRole("textbox", { name: "Tin nhắn cho AI" })
    .fill("TEST FIXTURE query");
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(
    page.getByText("TEST FIXTURE – sourced recommendation"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Mở nguồn" })).toBeVisible();
  await page.getByText("Các bước công cụ được báo cáo").click();
  await expect(page.getByText("search_events", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "TEST FIXTURE – view event" }).click();
  await expect(
    page.getByRole("heading", { name: fixture.title }),
  ).toBeVisible();
});

test("cold deep link: GET, retry, reload, mobile keyboard and axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let gets = 0;
  await page.route("**/api/events/fixture-event", async (r) => {
    expect(r.request().method()).toBe("GET");
    gets++;
    if (gets === 1)
      return r.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
        },
      });
    return r.fulfill({ json: { ok: true, data: { event: fixture } } });
  });
  await page.goto("/events/fixture-event");
  await expect(page.locator(".notice.error")).toContainText("Dịch vụ tìm kiếm đang gián đoạn");
  await page.unroute("**/api/events/search");
  await page.route("**/api/events/search", r => r.fulfill({json:{ok:true,data:{
    events:[],evidence:[],warnings:["EXA_UNAVAILABLE","NO_VERIFIABLE_EVENT_FOUND"],
    freshness:{checkedAt:null,stale:true}
  }}}));
  await page.getByRole("button",{name:"Thử lại"}).click();
  await expect(page.getByText("Chưa tìm được sự kiện có đủ thông tin xác minh")).toBeVisible();
  await expect(page.getByText("EXA_UNAVAILABLE")).toHaveCount(0);
  await expect(page.getByText("NO_VERIFIABLE_EVENT_FOUND")).toHaveCount(0);
  await expect(page.getByText("Dữ liệu có thể đã cũ. Xác minh lại trước khi đi.")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: fixture.title })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(
    page.getByRole("heading", { name: fixture.title }),
  ).toBeVisible();
  await expect(
    page.getByText("Đã xác nhận trong danh mục máy chủ.", { exact: false }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Xác minh lại" }),
  ).toBeEnabled();
  expect(gets).toBeGreaterThanOrEqual(3);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Bỏ qua điều hướng" }),
  ).toBeFocused();
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
test("typed 404 and malformed event ID never masquerade as valid details", async ({
  page,
}) => {
  await page.route("**/api/events/fixture-event", (r) =>
    r.fulfill({
      status: 404,
      json: {
        ok: false,
        error: { code: "NOT_FOUND", message: "TEST FIXTURE" },
      },
    }),
  );
  await page.goto("/events/fixture-event");
  await expect(page.locator(".notice.error")).toContainText(
    "Không tìm thấy sự kiện",
  );
  await page.route("**/api/events/fixture-event", (r) =>
    r.fulfill({
      json: { ok: true, data: { event: { ...fixture, id: "wrong-id" } } },
    }),
  );
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator(".notice.error")).toContainText("hợp đồng dữ liệu");
  await expect(page.getByRole("heading", { name: fixture.title })).toHaveCount(
    0,
  );
});
test("stale session cache cannot authorize watch or show current prices", async ({
  page,
}) => {
  await page.addInitScript(
    (event) =>
      sessionStorage.setItem(
        "eventlink-retrieved-events-v1",
        JSON.stringify([event]),
      ),
    fixture,
  );
  await page.route("**/api/events/fixture-event", (r) =>
    r.fulfill({ status: 503, body: "TEST FIXTURE" }),
  );
  await page.goto("/events/fixture-event");
  await expect(page.locator(".notice.error")).toContainText("Dịch vụ tìm kiếm đang gián đoạn");
  await page.unroute("**/api/events/search");
  await page.route("**/api/events/search", r => r.fulfill({json:{ok:true,data:{
    events:[],evidence:[],warnings:["EXA_UNAVAILABLE","NO_VERIFIABLE_EVENT_FOUND"],
    freshness:{checkedAt:null,stale:true}
  }}}));
  await page.getByRole("button",{name:"Thử lại"}).click();
  await expect(page.getByText("Chưa tìm được sự kiện có đủ thông tin xác minh")).toBeVisible();
  await expect(page.getByText("EXA_UNAVAILABLE")).toHaveCount(0);
  await expect(page.getByText("NO_VERIFIABLE_EVENT_FOUND")).toHaveCount(0);
  await expect(page.getByText("Dữ liệu có thể đã cũ. Xác minh lại trước khi đi.")).toHaveCount(0);
  await expect(
    page.getByText("Bản lưu cũ trong phiên", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Chưa rõ giá", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Xác minh lại" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("checkbox", {
      name: "Tôi đồng ý tạo theo dõi cho sự kiện này.",
    }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Bật theo dõi" }),
  ).toBeDisabled();
});
test("partial catalog persistence and stale search evidence are explicit", async ({
  page,
}) => {
  await page.route("**/api/events/search", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          events: [
            fixture,
            { ...fixture, id: "fixture-other", title: "TEST FIXTURE – other" },
          ],
          persistedEventIds: [fixture.id],
          evidence: [ev],
          warnings: ["CATALOG_PERSISTENCE_INCOMPLETE"],
          freshness: { checkedAt: null, stale: true },
        },
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await expect(
    page.getByText("Đã xác nhận trong danh mục máy chủ", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Chưa xác nhận lưu danh mục", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Một số sự kiện chưa được xác nhận", { exact: false }),
  ).toBeVisible();
  await expect(page.locator(".event-card .ticket-unknown")).toHaveCount(2);
});
test("assistant privacy bilingual, disabled and timeout errors", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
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
  await expect(page.locator("#assistant-privacy")).toContainText(
    "Không nhập mật khẩu",
  );
  await expect(page.locator("#message")).toHaveAttribute("maxlength", "2000");
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(page.locator("#assistant-privacy")).toContainText(
    "Do not enter passwords",
  );
  await page
    .getByRole("textbox", { name: "Message to AI" })
    .fill("TEST FIXTURE");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".notice.error")).toContainText("AI is disabled");
  await page.route("**/api/assistant", (r) =>
    r.fulfill({
      status: 504,
      json: { ok: false, error: { code: "TIMEOUT", message: "TEST FIXTURE" } },
    }),
  );
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".notice.error")).toContainText("timed out");
  await expect(page.locator(".assistant-bubble")).toHaveCount(0);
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
});
