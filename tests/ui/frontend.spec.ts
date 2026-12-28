import { test, expect } from "@playwright/test";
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
test("desktop: discover, provenance and event detail with labeled fixture", async ({
  page,
}) => {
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
  await expect(page.getByText("TEST FIXTURE – unable to verify")).toBeVisible();
});
test("backend unavailable, error and no fake fallback", async ({ page }) => {
  await page.route("**/api/events/search", (r) =>
    r.fulfill({ status: 503, body: "Unavailable" }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm sự kiện", exact: true }).click();
  await expect(page.locator(".notice.error")).toContainText("backend");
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
        json: { ok: true, data: { watches: deleted ? [] : [watch] } },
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
