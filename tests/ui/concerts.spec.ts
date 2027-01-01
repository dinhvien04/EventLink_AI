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
  evidence: [
    price,
    status,
    {
      ...price,
      id: "fixture-sale",
      claim: "ticket_sale_start",
      excerpt: "Offer.availabilityStarts=" + sale,
    },
  ],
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
    expect(r.request().method()).toBe("GET");
    const q = new URL(r.request().url()).searchParams;
    if (q.get("limit") === "6") return r.fulfill({ json: respond([item]) });
    catalogCalls++;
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

test("calendar downloads actual UTC performance and evidenced sale only; Vietnam time preview", async ({
  page,
}) => {
  const fixed = {
    ...item,
    event: {
      ...event,
      startsAt: "2027-01-03T20:00:00Z",
      evidence: [
        price,
        status,
        {
          ...price,
          id: "fixture-sale",
          claim: "ticket_sale_start",
          excerpt: "Offer.availabilityStarts=2027-01-01T02:00:00.000Z",
          url: "https://example.test/verified-sale",
        },
      ],
    },
    onSaleAt: "2027-01-01T02:00:00Z",
  };
  const unsupported = {
    ...unknown,
    onSaleAt: fixed.onSaleAt,
    event: { ...unknown.event, evidence: [status] },
  };
  await page.route("**/api/concerts?*", (r) =>
    r.fulfill({ json: respond([fixed, unsupported]) }),
  );
  await page.goto("/concerts/calendar");
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  const performance = page.getByRole("button", {
    name: /Download performance/,
  });
  const release = page.getByRole("button", { name: /Download sale reminder/ });
  await expect(performance).toHaveCount(1);
  await expect(release).toHaveCount(1);
  await expect(
    page.locator(".concert-calendar-action").filter({ has: performance }),
  ).toContainText("03:00");
  await expect(
    page.locator(".concert-calendar-action").filter({ has: release }),
  ).toContainText("09:00");
  await expect(
    page.getByText("Sale reminder, not confirmation of stock."),
  ).toBeVisible();
  const { readFile } = await import("node:fs/promises");
  for (const [button, filename, utc] of [
    [performance, "eventlink-performance.ics", "20270103T200000Z"],
    [release, "eventlink-sale.ics", "20270101T020000Z"],
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button.click(),
    ]);
    expect(download.suggestedFilename()).toBe(filename);
    const content = await readFile((await download.path())!, "utf8");
    expect(content).toContain("DTSTART:" + utc);
    expect(content).not.toContain("DTEND:");
    if (filename === "eventlink-sale.ics")
      expect(content).toContain("URL:https://example.test/verified-sale\r\n");
  }
});

test("R3-A1 conflicting, mismatched or future sale evidence hides dates and downloads on hub and agenda", async ({
  page,
}) => {
  // The UI freshness clock rounds upward for ticket status. A future
  // observation inside that same 10-second window must still be unavailable.
  const fixedNow = Math.floor(Date.now() / 10000) * 10000 + 1000;
  await page.clock.setFixedTime(new Date(fixedNow));
  const target = "2027-02-01T00:00:00.000Z";
  const validSale = {
    ...price,
    id: "fixture-sale",
    claim: "ticket_sale_start",
    excerpt: "Offer.availabilityStarts=" + target,
  };
  const differentSale = {
    ...validSale,
    id: "fixture-mismatch",
    excerpt: "Offer.availabilityStarts=2026-12-29T05:00:00.000Z",
  };
  const cases = [
    { name: "Mismatch", evidence: [differentSale] },
    { name: "Conflict", evidence: [validSale, differentSale] },
    { name: "Missing excerpt", evidence: [{ ...validSale, excerpt: null }] },
    {
      name: "Future source",
      evidence: [
        {
          ...validSale,
          retrievedAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      ],
    },
    {
      name: "Near future source",
      evidence: [
        { ...validSale, retrievedAt: new Date(fixedNow + 1000).toISOString() },
      ],
    },
  ].map(({ name, evidence }) => ({
    ...item,
    onSaleAt: target,
    event: {
      ...event,
      id: "fixture-" + name,
      title: "TEST FIXTURE — " + name,
      startsAt: null,
      evidence,
      offers: [],
    },
  }));
  await page.route("**/api/concerts?*", (r) =>
    r.fulfill({ json: respond(cases) }),
  );
  await page.goto("/concerts");
  await expect(page.locator(".concert-card")).toHaveCount(cases.length);
  for (const c of cases) {
    const card = page
      .locator(".concert-card")
      .filter({ hasText: c.event.title });
    await expect(card.locator(".concert-sale strong")).toHaveText("Chưa rõ");
    await expect(
      card.getByRole("button", { name: /Tải lịch mở bán/ }),
    ).toHaveCount(0);
    await expect(card.locator(".concert-sale .concert-countdown")).toHaveCount(
      0,
    );
  }
  await page.getByRole("link", { name: "Lịch concert", exact: true }).click();
  const rows = page
    .locator(".concert-agenda-row")
    .filter({ has: page.locator(".concert-sale-badge") });
  await expect(rows).toHaveCount(cases.length);
  for (const c of cases) {
    const row = rows.filter({ hasText: c.event.title });
    await expect(row.locator(".concert-agenda-time strong")).toHaveText(
      "Chưa rõ",
    );
    await expect(
      row.getByRole("button", { name: /Tải lịch mở bán/ }),
    ).toHaveCount(0);
    await expect(row.locator(".concert-countdown")).toHaveCount(0);
  }
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(rows.first().locator(".concert-agenda-time strong")).toHaveText(
    "Unknown",
  );
  await expect(
    page.getByRole("button", { name: /Download sale reminder/ }),
  ).toHaveCount(0);
});

test("catalog distinguishes unsynced empty, synced no match and error; manual Discover does not auto retrieve", async ({
  page,
}) => {
  let calls = 0,
    retrieval = 0;
  await page.route("**/api/events/search", (r) => {
    retrieval++;
    return r.abort();
  });
  await page.route("**/api/assistant", (r) => {
    retrieval++;
    return r.abort();
  });
  await page.route("**/api/concerts?*", (r) => {
    if (new URL(r.request().url()).searchParams.get("limit") === "6")
      return r.fulfill({ json: respond([]) });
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
        json: {
          ok: true,
          data: { items: [], nextCursor: null, lastSuccessfulSyncAt: null },
        },
      });
    return r.fulfill({ json: respond([]) });
  });
  await page.goto("/concerts");
  await expect(page.locator(".notice.error")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Khám phá sự kiện", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(
    page.getByText("Chưa ghi nhận nguồn đồng bộ thành công"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Làm mới", exact: true }).click();
  await expect(page.getByText("Không có concert phù hợp")).toBeVisible();
  await page
    .getByRole("link", { name: "Khám phá sự kiện", exact: true })
    .click();
  await expect(page).toHaveURL("/");
  expect(retrieval).toBe(0);
  expect(calls).toBe(3);
});

test("mobile bilingual price history: exact offer, currency-separated comparisons, unknown gaps and evidence table", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const times = Array.from({ length: 6 }, (_, i) =>
    new Date(Date.parse(ts) - (6 - i) * 60000).toISOString(),
  );
  const obs = (
    i: number,
    min: number | null,
    max: number | null,
    currency: string | null,
  ) => ({
    observedAt: times[i],
    priceMin: min,
    priceMax: max,
    currency,
    status: "UNKNOWN",
    evidence: min === null ? [] : [{ ...price, retrievedAt: times[i] }],
  });
  await page.route("**/api/events/fixture-concert", (r) =>
    r.fulfill({ json: { ok: true, data: { event } } }),
  );
  await page.route("**/api/concerts/fixture-concert/history?*", (r) => {
    const offerId = new URL(r.request().url()).searchParams.get("offerId");
    return r.fulfill({
      json: {
        ok: true,
        data: {
          eventId: event.id,
          offerId,
          observations:
            offerId === offer.id
              ? [
                  obs(0, 10000, 10000, "VND"),
                  obs(1, null, null, null),
                  obs(2, 10, 20, "USD"),
                  obs(3, 15000, 15000, "VND"),
                  obs(4, 20000, 20000, "VND"),
                  obs(5, 25, 25, "USD"),
                ]
              : [],
        },
      },
    });
  });
  await page.goto("/events/fixture-concert");
  const select = page.getByRole("combobox", { name: "Loại vé", exact: true });
  await select.selectOption(offer.id);
  const history = page.locator(".concert-history");
  await expect(history.getByRole("table")).toBeVisible();
  await expect(history.getByRole("row")).toHaveCount(7);
  await expect(
    history.getByRole("cell").filter({ hasText: "Chưa rõ giá" }),
  ).toBeVisible();
  await expect(history.getByText("Tăng giữa hai quan sát")).toBeVisible();
  await expect(
    history.getByText("Không có cặp quan sát liền nhau để so sánh."),
  ).toBeVisible();
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(history.getByText("Recorded price trend")).toBeVisible();
  await expect(
    history.getByText("Increased between observations"),
  ).toBeVisible();
  await expect(
    history.getByText("No adjacent comparable observations."),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await history
    .getByText("Observation sources", { exact: true })
    .first()
    .click();
  await expect(
    history.getByText("TEST FIXTURE – seller").first(),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await axe(page);
  await page
    .getByRole("combobox", { name: "Ticket type", exact: true })
    .selectOption(other.id);
  await expect(
    history.getByText("No historical observations for this ticket type."),
  ).toBeVisible();
  await expect(history.getByRole("table")).toHaveCount(0);
});

test("switching concert time groups preserves every showtime including unknowns without another request", async ({page})=>{
 let calls=0;
 await page.route("**/api/concerts?*",r=>{calls++;return r.fulfill({json:respond([item,unknown])})});
 await page.goto("/concerts/calendar");
 for (const label of ["Tuần","Tháng","Ngày"]){
   const button=page.getByRole("button",{name:label,exact:true});
   await button.click();
   await expect(button).toHaveAttribute("aria-pressed","true");
   await expect(page.locator(".concert-agenda-row")).toHaveCount(4);
   await expect(page.getByRole("heading",{name:"Chưa rõ ngày"})).toBeVisible();
 }
 expect(calls).toBe(1);
});

test("same-day schedules stay distinct from upcoming shows and unknown prices never imply free tickets", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-01T12:30:00Z"));
  const show = (id: string, startsAt: string, endsAt: string | null = null) => ({
    ...unknown, event: { ...unknown.event, id, title: id, startsAt, endsAt },
  });
  await page.route("**/api/concerts?*", r => r.fulfill({ json: respond([
    show("elapsed", "2027-01-01T08:00:00Z", "2027-01-01T12:00:00Z"),
    show("uncertain", "2027-01-01T08:00:00Z"),
    show("live", "2027-01-01T12:00:00Z", "2027-01-01T14:00:00Z"),
    show("next", "2027-01-02T12:00:00Z"),
  ]) }));
  await page.goto("/concerts");
  const cards = page.locator(".concert-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByRole("heading")).toHaveText("next");
  await expect(page.getByText("3 sự kiện trên trang 1")).toBeVisible();
  await expect(page.getByText("Đã qua giờ bắt đầu · chưa rõ giờ kết thúc")).toHaveCount(1);
  await expect(page.getByText("Đang diễn ra theo lịch")).toHaveCount(1);
  await expect(page.getByText("Mốc mở bán", { exact: true })).toHaveCount(0);
  await page.getByLabel("Tình trạng vé", { exact: true }).selectOption("UNKNOWN");
  await page.getByLabel("Ngân sách vé (VND)").selectOption("0");
  await expect(cards).toHaveCount(0);
  await page.getByRole("button", { name: "Bỏ lọc ngân sách" }).click();
  await expect(page.getByLabel("Tình trạng vé", { exact: true })).toHaveValue("UNKNOWN");
  await expect(cards).toHaveCount(3);
});
