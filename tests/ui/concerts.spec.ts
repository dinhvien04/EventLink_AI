import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type {
  Event,
  Evidence,
  TicketOffer,
} from "../../src/contracts/eventlink";
import type { ConcertItem } from "../../src/lib/concerts";

const ts = new Date(Date.now() - 30000).toISOString(),
  future = new Date(Date.now() + 86400000 * 14).toISOString(),
  sale = new Date(Date.now() + 86400000 * 2).toISOString();
const url = "https://example.test/official-ticket";
const price: Evidence = {
  id: "fixture-price",
  title: "TEST FIXTURE – seller",
  url,
  sourceType: "authorized_seller",
  retrievedAt: ts,
  claim: "ticket_offer",
  excerpt: null,
  limitations: "Synthetic test source",
};
const status: Evidence = {
  ...price,
  id: "fixture-status",
  claim: "ticket_status",
};
const offer: TicketOffer = {
  id: "fixture-vip",
  category: "TEST FIXTURE VIP",
  seatingType: "seated",
  priceMin: 200000,
  priceMax: 200000,
  currency: "VND",
  status: "AVAILABLE_VERIFIED",
  bookingUrl: url,
  checkedAt: ts,
  evidenceIds: [price.id, status.id],
};
const other: TicketOffer = {
  ...offer,
  id: "fixture-general",
  category: "TEST FIXTURE General",
  status: "UNKNOWN",
  priceMin: null,
  priceMax: null,
  bookingUrl: "https://unknown.test/book",
  checkedAt: null,
  evidenceIds: [],
};
const event: Event = {
  id: "fixture-concert",
  title: "TEST FIXTURE – Concert",
  category: "concert",
  organizer: "TEST FIXTURE",
  startsAt: future,
  endsAt: null,
  timezone: "Asia/Ho_Chi_Minh",
  venue: "TEST FIXTURE Hall",
  city: "Hà Nội",
  country: "VN",
  officialUrl: url,
  offers: [offer, other],
  accessibility: { status: "unknown", details: null, evidenceIds: [] },
  evidence: [price, status],
};
const item: ConcertItem = {
  event,
  artistNames: ["TEST FIXTURE Artist"],
  onSaleAt: sale,
  lastSyncedAt: ts,
};
const unknown: ConcertItem = {
  event: {
    ...event,
    id: "fixture-other",
    title: "TEST FIXTURE – Unknown dates",
    startsAt: null,
    offers: [],
    evidence: [],
    officialUrl: null,
  },
  artistNames: null,
  onSaleAt: null,
  lastSyncedAt: null,
};
const respond = (items: ConcertItem[], nextCursor: string | null = null) => ({
  ok: true,
  data: { items, nextCursor, lastSuccessfulSyncAt: ts },
});
async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
}

test("desktop concert catalog: navigation, catalog-only GET, filter artist/city/date and opaque pagination", async ({
  page,
}) => {
  let catalogCalls = 0,
    liveSearch = 0;
  await page.route("**/api/events/search", (r) => {
    liveSearch++;
    return r.abort();
  });
  await page.route("**/api/concerts?*", (r) => {
    catalogCalls++;
    expect(r.request().method()).toBe("GET");
    const q = new URL(r.request().url()).searchParams;
    expect(q.get("limit")).toBe("20");
    if (q.get("keyword")) {
      expect(q.get("keyword")).toBe("TEST FIXTURE Artist");
      expect(q.get("city")).toBe("Hà Nội");
      expect(q.get("from")).toBe("2027-01-01");
      expect(q.get("to")).toBe("2027-12-31");
      return r.fulfill({ json: respond([item]) });
    }
    return r.fulfill({
      json:
        q.get("cursor") === "opaque+/="
          ? respond([unknown])
          : respond([item], "opaque+/="),
    });
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Concerts", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Concert Hub" }),
  ).toBeVisible();
  await expect(
    page.getByText("TEST FIXTURE Artist", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Lần đồng bộ thành công gần nhất")).toBeVisible();
  await expect(
    page.getByText("Quan sát nguồn gần nhất", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trang tiếp" }).click();
  await expect(
    page.getByRole("heading", { name: unknown.event.title }),
  ).toBeVisible();
  await expect(page.getByText("Chưa có nghệ sĩ được xác nhận")).toBeVisible();
  await page.getByRole("button", { name: "Trang trước" }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await page.getByLabel("Nghệ sĩ hoặc tên concert").fill("TEST FIXTURE Artist");
  await page.getByLabel("Thành phố", { exact: true }).fill("Hà Nội");
  await page.getByLabel("Từ ngày").fill("2027-01-01");
  await page.getByLabel("Đến ngày").fill("2027-12-31");
  await page.getByRole("button", { name: "Lọc concert" }).click();
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Trang tiếp" })).toBeDisabled();
  expect(catalogCalls).toBe(4);
  expect(liveSearch).toBe(0);
  await axe(page);
});

test("concert catalog error, malformed response, retry, empty and no fabricated cards", async ({
  page,
}) => {
  let count = 0;
  await page.route("**/api/concerts?*", (r) => {
    count++;
    return count === 1
      ? r.fulfill({
          status: 503,
          json: {
            ok: false,
            error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
          },
        })
      : count === 2
        ? r.fulfill({
            json: {
              ok: true,
              data: {
                items: [{ ...item, onSaleAt: "soon" }],
                nextCursor: null,
                lastSuccessfulSyncAt: null,
              },
            },
          })
        : r.fulfill({ json: respond([]) });
  });
  await page.goto("/concerts");
  await expect(page.locator(".notice.error")).toBeVisible();
  await expect(page.locator(".concert-card")).toHaveCount(0);
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator(".notice.error")).toContainText("hợp đồng dữ liệu");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Không có concert phù hợp")).toBeVisible();
  await expect(page.locator(".concert-card")).toHaveCount(0);
});

test("mobile bilingual calendar groups dates, explicit unknowns and countdowns; keyboard and axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/concerts?*", (r) =>
    r.fulfill({ json: respond([item, unknown]) }),
  );
  await page.goto("/concerts");
  await expect(page.getByRole("heading", { name: event.title })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Lịch concert", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Lịch concert", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Chưa rõ ngày", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".concert-agenda-row")).toHaveCount(4);
  await expect(page.locator(".concert-countdown")).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  // Test first-tab navigation on a cold document, not after clicking a client link.
  await page.reload();
  await expect(page.locator(".concert-agenda-row")).toHaveCount(4);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Bỏ qua điều hướng" }),
  ).toBeFocused();
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(
    page.getByRole("heading", { name: "Concert calendar", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Unknown dates", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Artist not confirmed", { exact: true }),
  ).toHaveCount(2);
  await axe(page);
});

test("ticket journey: exact confirmed seller, select offer, history retry/mismatch, verify and consented watch", async ({
  page,
}) => {
  await page.route("**/api/events/fixture-concert", (r) =>
    r.fulfill({ json: { ok: true, data: { event } } }),
  );
  let historyCalls = 0;
  await page.route("**/api/concerts/fixture-concert/history?*", (r) => {
    historyCalls++;
    expect(r.request().method()).toBe("GET");
    expect(new URL(r.request().url()).searchParams.get("offerId")).toBe(
      offer.id,
    );
    if (historyCalls === 1)
      return r.fulfill({
        status: 503,
        json: {
          ok: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
        },
      });
    if (historyCalls === 2)
      return r.fulfill({
        json: {
          ok: true,
          data: { eventId: event.id, offerId: other.id, observations: [] },
        },
      });
    return r.fulfill({
      json: {
        ok: true,
        data: {
          eventId: event.id,
          offerId: offer.id,
          observations: [
            {
              observedAt: ts,
              priceMin: 100000,
              priceMax: 100000,
              currency: "VND",
              status: "ON_SALE_UNVERIFIED",
              evidence: [price],
            },
          ],
        },
      },
    });
  });
  await page.route("**/api/events/verify", (r) => {
    expect(r.request().postDataJSON().offerId).toBe(offer.id);
    return r.fulfill({
      json: {
        ok: true,
        data: {
          status: "AVAILABLE_VERIFIED",
          checkedAt: ts,
          offerId: offer.id,
          evidence: [status],
          warnings: [],
        },
      },
    });
  });
  await page.route("**/api/watchlist", (r) => {
    expect(r.request().postDataJSON()).toEqual({
      eventId: event.id,
      consent: true,
    });
    return r.fulfill({
      json: {
        ok: true,
        data: {
          watch: {
            id: "fixture-watch",
            eventId: event.id,
            eventTitle: event.title,
            enabled: true,
            lastCheckedAt: null,
            nextCheckAt: null,
            status: "UNKNOWN",
            changes: [],
            evidence: [],
          },
        },
      },
    });
  });
  await page.goto("/events/fixture-concert");
  await expect(
    page.getByRole("link", { name: "Đến trang bán vé chính thức" }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("link", { name: "Đến trang bán vé chính thức" }),
  ).toHaveAttribute("href", url);
  await expect(
    page.getByText("Chưa xác nhận link bán vé chính thức còn hiệu lực."),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Loại vé", exact: true })
    .selectOption(offer.id);
  const history = page.locator(".concert-history");
  await expect(history.locator(".notice.error")).toBeVisible();
  await history.getByRole("button", { name: "Thử lại" }).click();
  await expect(history.locator(".notice.error")).toContainText(
    "hợp đồng dữ liệu",
  );
  await history.getByRole("button", { name: "Thử lại" }).click();
  await expect(history.getByText("Trước đây", { exact: false })).toBeVisible();
  await expect(
    history.getByText("Quan sát lịch sử từ nguồn", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Xác minh lại" }).click();
  await expect(page.locator(".verification-result")).toContainText(
    "Đã xác minh còn vé",
  );
  await expect(
    page.getByRole("button", { name: "Bật theo dõi" }),
  ).toBeDisabled();
  await page.getByRole("checkbox", { name: /Tôi đồng ý tạo theo dõi/ }).check();
  await page.getByRole("button", { name: "Bật theo dõi" }).click();
  await expect(
    page.getByRole("button", { name: "Đã lưu theo dõi" }),
  ).toBeDisabled();
});
test("stale concert projection withholds current price/status and official seller CTA", async ({
  page,
}) => {
  const old = new Date(Date.now() - 8 * 3600000).toISOString();
  await page.route("**/api/events/fixture-concert", (r) =>
    r.fulfill({
      json: {
        ok: true,
        data: {
          event: {
            ...event,
            offers: [{ ...offer, checkedAt: old }],
            evidence: event.evidence.map((e) => ({ ...e, retrievedAt: old })),
          },
        },
      },
    }),
  );
  await page.goto("/events/fixture-concert");
  await expect(page.getByText("Chưa rõ giá", { exact: true })).toBeVisible();
  await expect(page.getByText("Chưa xác định", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Đến trang bán vé chính thức" }),
  ).toHaveCount(0);
});
