import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { MapEvent } from "../../src/lib/event-map";

// Browser-only synthetic schedules, positions and responses. No real geolocation or tiles.
const now = Date.parse("2026-12-31T03:00:00Z");
const at = new Date(now - 30000).toISOString();
const sourceUrl = "https://fixture.example.org/venue";
function fixture(id: string, patch: Partial<MapEvent> = {}): MapEvent {
  return {
    id,
    title: "TEST FIXTURE " + id,
    category: "concert",
    organizer: null,
    startsAt: "2027-01-02T12:00:00Z",
    endsAt: null,
    timezone: "Asia/Ho_Chi_Minh",
    city: "Hà Nội",
    country: "VN",
    venue: "TEST Mỹ Đình",
    officialUrl: sourceUrl,
    location: { latitude: 21, longitude: 105, sourceUrl, verifiedAt: at },
    offers: [
      {
        id: "offer",
        category: "TEST",
        priceMin: 90000,
        priceMax: 100000,
        currency: "VND",
        status: "UNKNOWN",
        checkedAt: at,
        bookingUrl: null,
        evidenceIds: ["price"],
        seatingType: "unknown",
      },
    ],
    accessibility: { status: "unknown", details: null, evidenceIds: [] },
    evidence: [
      {
        id: "price",
        url: sourceUrl,
        title: "TEST fixture",
        claim: "ticket_offer",
        retrievedAt: at,
        sourceType: "authorized_seller",
        excerpt: null,
        limitations: null,
      },
    ],
    ...patch,
  };
}
const items = [
  fixture("first"),
  fixture("near", {
    location: { latitude: 21.012, longitude: 105, sourceUrl, verifiedAt: at },
  }),
  fixture("far", {
    category: "sports",
    city: "Đà Nẵng",
    venue: "TEST stadium",
    location: { latitude: 16, longitude: 108, sourceUrl, verifiedAt: at },
  }),
  fixture("missing", { location: null, offers: [] }),
  fixture("expired", { startsAt: "2026-12-29T03:00:00Z" }),
];
async function setup(page: Page, events = items) {
  await page.clock.setFixedTime(new Date(now));
  let requests = 0;
  await page.route("**/api/catalog/events?*", (route) => {
    requests++;
    const params = new URL(route.request().url()).searchParams;
    expect(params.has("latitude")).toBe(false);
    expect(params.has("longitude")).toBe(false);
    return route.fulfill({
      json: {
        ok: true,
        data: {
          events: events.map((e) => ({ ...e, location: undefined })),
          persistedEventIds: events.map((e) => e.id),
          evidence: [],
          warnings: [],
          freshness: { checkedAt: at, stale: true },
          nextCursor: null,
        },
      },
    });
  });
  await page.route("**/api/catalog/map", (route) => {
    expect(route.request().postDataJSON()).toEqual(
      expect.objectContaining({ bbox: [101, 6, 118, 24], limit: 20 }),
    );
    expect(route.request().postDataJSON().near).toBeUndefined();
    const mapped = events.filter((e) => e.location);
    return route.fulfill({
      json: {
        ok: true,
        data: {
          events: mapped,
          persistedEventIds: mapped.map((e) => e.id),
          evidence: [],
          warnings: [],
          freshness: { checkedAt: at, stale: true },
          nextCursor: null,
        },
      },
    });
  });
  await page.route("**/api/events/*", (route) => {
    const event = events.find((e) =>
      route
        .request()
        .url()
        .endsWith("/" + e.id),
    );
    return route.fulfill({
      json: { ok: true, data: { event: { ...event, location: undefined } } },
    });
  });
  return () => requests;
}

test("map clusters, list filters, popup, explicit watch, detail and list restoration", async ({
  page,
}) => {
  const requests = await setup(page);
  let watches = 0;
  await page.route("**/api/watchlist", (r) => {
    if (r.request().method() !== "POST")
      return r.fulfill({ json: { ok: true, data: { watches: [] } } });
    watches++;
    expect(r.request().postDataJSON()).toEqual({
      eventId: "first",
      consent: true,
    });
    return r.fulfill({
      json: {
        ok: true,
        data: {
          watch: {
            id: "test",
            eventId: "first",
            eventTitle: "TEST",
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
  await page.goto("/map");
  const list = page.locator("#map-list");
  await expect(list.getByRole("article")).toHaveCount(4);
  await expect(list).toContainText("Chưa có tọa độ");
  await page.locator(".leaflet-marker-icon[title='2 sự kiện']").click();
  await page.locator(".leaflet-marker-icon[title*='first']").click();
  const popup = page.locator("main aside");
  await expect(popup).toContainText("TEST FIXTURE first");
  await expect(popup.getByText("Google Maps")).toHaveAttribute(
    "href",
    /destination=21%2C105/,
  );
  await page.getByLabel("Đóng thông tin").click();
  await page.getByRole("searchbox").fill("my dinh");
  await page.getByLabel("Thể loại").selectOption("concert");
  await page.getByLabel("Ngày diễn ra").fill("2027-01-02");
  await page.getByLabel("Giá tối đa (VND)").fill("99999");
  await expect(list.getByRole("article")).toHaveCount(0);
  await page.getByLabel("Giá tối đa (VND)").fill("100000");
  await expect(list.getByRole("article")).toHaveCount(2);
  const first = list.getByRole("article").first();
  await first.getByText("Theo dõi", { exact: true }).click();
  expect(watches).toBe(0);
  await first.getByText("Đồng ý theo dõi").click();
  await expect(first.getByText("Đang theo dõi")).toBeVisible();
  expect(watches).toBe(1);
  await first.getByText("Chi tiết").click();
  await expect(
    page.getByRole("heading", { name: "TEST FIXTURE first" }),
  ).toBeVisible();
  const before = requests();
  await page.getByText("Quay lại bản đồ").click();
  await expect(page.getByRole("searchbox")).toHaveValue("my dinh");
  await expect(list.getByRole("article")).toHaveCount(2);
  expect(requests()).toBe(before);
});

async function denyLocation(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (_: unknown, deny: () => void) => {
          document.body.dataset.requested = "yes";
          deny();
        },
      },
    });
  });
}

test("denied location is opt-in, mobile sheet, bilingual manual venue search and axe", async ({
  page,
}) => {
  await setup(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await denyLocation(page);
  await page.goto("/map");
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-requested",
    "yes",
  );
  await page.getByText("Gần tôi", { exact: true }).click();
  await expect(page.getByText(/Không lấy được vị trí/)).toBeVisible();
  await page.getByRole("searchbox").fill("da nang");
  await expect(page.locator("#map-list article")).toHaveCount(1);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await page.getByRole("button", { name: /Events .*mapped/ }).click();
  await expect(page.locator("#map-list")).not.toBeVisible();
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
test("near me uses only a granted fix and no personal coordinates in storage or URL", async ({
  page,
  context,
}) => {
  const requests = await setup(page);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.01123, longitude: 105.00123 });
  await page.goto("/map");
  const list = page.locator("#map-list");
  await expect(list.getByRole("article")).toHaveCount(4);
  await page.getByText("Gần tôi", { exact: true }).click();
  const select = page.getByLabel("Bán kính");
  for (const k of ["2", "5", "10", "20", "50"]) {
    await select.selectOption(k);
    await expect(list.getByRole("article")).toHaveCount(2);
  }
  await expect(list.getByRole("article").first()).toContainText(
    "TEST FIXTURE near",
  );
  expect(requests()).toBe(1);
  expect(
    await page.evaluate(() =>
      JSON.stringify([
        location.href,
        localStorage,
        sessionStorage,
        history.state,
      ]),
    ),
  ).not.toContain("21.01123");
  await page.getByRole("searchbox").fill("da nang");
  await expect(list.getByRole("article")).toHaveCount(0);
  await page.getByText("Tắt vị trí").click();
  await expect(list.getByRole("article")).toHaveCount(1);
  await page.getByRole("searchbox").clear();
  await expect(list.getByRole("article")).toHaveCount(4);
});

test("map outage keeps manual search available and retries only the map", async ({
  page,
}) => {
  const requests = await setup(page);
  await denyLocation(page);
  await page.route(
    "**/api/catalog/map",
    (r) =>
      r.fulfill({
        status: 503,
        json: { ok: false, error: { code: "SERVICE_UNAVAILABLE" } },
      }),
    { times: 1 },
  );
  await page.goto("/map");
  await expect(page.getByText(/Không tải được dữ liệu bản đồ/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Gần tôi" })).toBeDisabled();
  await expect(page.locator("#map-list article")).toHaveCount(4);
  await expect(page.locator("#map-list article").first()).toContainText(
    "Chưa có tọa độ",
  );
  await expect(page.locator(".leaflet-marker-icon[title]")).toHaveCount(0);
  await page.getByRole("searchbox").fill("da nang");
  await expect(page.locator("#map-list article")).toHaveCount(1);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(page.getByText(/Map data unavailable/)).toBeVisible();
  await page.getByRole("button", { name: "Retry map" }).click();
  await expect(page.getByRole("button", { name: "Near me" })).toBeEnabled();
  await expect(page.getByText(/Map data unavailable/)).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("da nang");
  await expect(page.locator(".leaflet-marker-icon[title*='far']")).toHaveCount(
    1,
  );
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-requested",
    "yes",
  );
  expect(requests()).toBe(1);
});

test("an empty map is distinct from an outage and does not use location", async ({
  page,
}) => {
  await setup(page, [fixture("unmapped", { location: null })]);
  await denyLocation(page);
  await page.goto("/map");
  await expect(page.getByText(/Chưa có sự kiện nào có tọa độ/)).toBeVisible();
  await expect(page.locator("#map-list article")).toHaveCount(1);
  await page.getByRole("button", { name: /Chuyển sang tiếng Anh/ }).click();
  await expect(
    page.getByText(/No events in these results have coordinates/),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry map" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Near me" })).toBeDisabled();
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-requested",
    "yes",
  );
});

test("workshop detail shows matching map, secure links, share, copy, calendar and distinct schedules", async ({
  page,
}) => {
  const first = fixture("workshop", { category: "education" });
  first.offers[0].bookingUrl = sourceUrl;
  const later = fixture("later", {
    title: first.title,
    category: "education",
    startsAt: "2027-01-03T13:00:00Z",
  });
  const similar = fixture("similar", { category: "education" });
  await setup(page, [
    first,
    later,
    later,
    similar,
    fixture("wrong-category"),
    fixture("old", { category: "education", startsAt: "2026-02-12T05:00:00Z" }),
  ]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async ({ url }: { url: string }) =>
        (document.body.dataset.shared = url),
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (url: string) => (document.body.dataset.copied = url),
      },
    });
  });
  await page.goto("/events/workshop?from=discover");
  await expect(
    page.getByRole("link", { name: "Link đăng ký" }),
  ).toHaveAttribute("href", sourceUrl);
  await expect(page.locator(".leaflet-marker-icon[title]")).toHaveCount(1);
  await page.getByLabel("Chia sẻ sự kiện").click();
  await page.getByLabel("Sao chép liên kết").click();
  for (const key of ["data-shared", "data-copied"])
    await expect(page.locator("body")).toHaveAttribute(
      key,
      /\/events\/workshop$/,
    );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Tải lịch sự kiện/ }).click();
  const file = await download;
  const data = await (await file.createReadStream()).toArray();
  expect(Buffer.concat(data).toString()).toContain("DTSTART:20270102T120000Z");
  expect(Buffer.concat(data).toString()).not.toContain("DTEND");
  await page.getByRole("button", { name: "Xem lịch liên quan" }).click();
  await expect(page.getByText("Các suất khác")).toBeVisible();
  await expect(page.getByText("Sự kiện tương tự")).toBeVisible();
  await expect(page.locator('a[href="/events/later"]')).toHaveCount(1);
  await expect(page.locator('a[href="/events/similar"]')).toHaveCount(1);
  await expect(
    page.locator('a[href="/events/wrong-category"],a[href="/events/old"]'),
  ).toHaveCount(0);
});

for (const cancelled of [false, true]) {
  test(
    cancelled
      ? "source-cancelled event suppresses booking and calendar"
      : "known end suppresses booking and calendar",
    async ({ page }) => {
      const e = fixture(
        "closed",
        cancelled
          ? {}
          : {
              startsAt: "2026-12-30T02:00:00Z",
              endsAt: new Date(now).toISOString(),
            },
      );
      e.offers[0].bookingUrl = sourceUrl;
      if (cancelled)
        e.evidence.push({
          ...e.evidence[0],
          id: "cancel",
          claim: "event_lifecycle",
          excerpt: "eventStatus=EventCancelled",
        });
      await setup(page, [e]);
      await page.goto("/events/closed");
      await expect(
        page.getByText(
          cancelled ? "Sự kiện đã bị hủy." : "Sự kiện đã kết thúc.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: /Tải lịch|Xác minh lại|Xem vé 3D/ }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: /trang bán vé|Link đăng ký/ }),
      ).toHaveCount(0);
    },
  );
}

test("fit visible pins, reset nationwide, and browse shows sharing a venue on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const requests = await setup(page, [
    fixture("one"),
    fixture("two"),
    items[2],
  ]);
  await page.goto("/map");
  const stack = page.locator('.leaflet-marker-icon[title="2 sự kiện"]');
  const fit = page.getByRole("button", { name: "Vừa khung các ghim" });
  await expect(fit).toBeEnabled();
  await page.getByRole("searchbox").fill("Hanoi City");
  await fit.click();
  const map = page.locator(".leaflet-container");
  await expect(stack).toBeVisible();
  await expect
    .poll(async () => {
      const marker = await stack.boundingBox(),
        canvas = await map.boundingBox();
      return Math.abs(
        marker!.y + marker!.height / 2 - canvas!.y - canvas!.height / 2,
      );
    })
    .toBeLessThan(3);
  await stack.click();
  const popup = page.locator("main aside");
  await expect(popup).toContainText("TEST FIXTURE one");
  await popup.getByRole("button", { name: "Suất tiếp theo tại đây" }).click();
  await expect(popup).toContainText("TEST FIXTURE two");
  await expect(
    page.getByRole("button", { name: /Sự kiện .*có tọa độ/ }),
  ).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Xem toàn quốc" }).click();
  await expect(popup).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("Hanoi City");
  await page.getByRole("button", { name: "Xóa lọc" }).click();
  await expect(page.locator("#map-list article")).toHaveCount(3);
  expect(requests()).toBe(1);
});

test("503 midway preserves mapped schedules and retries the failed cursor only", async ({
  page,
}) => {
  const requests = await setup(page);
  const seen: (string | undefined)[] = [];
  await page.route("**/api/catalog/map", (route) => {
    const { cursor } = route.request().postDataJSON();
    seen.push(cursor);
    if (seen.length === 2)
      return route.fulfill({
        status: 503,
        json: { ok: false, error: { code: "SERVICE_UNAVAILABLE" } },
      });
    const events = cursor ? [items[2]] : [items[0]];
    return route.fulfill({
      json: {
        ok: true,
        data: {
          events,
          persistedEventIds: events.map((e) => e.id),
          warnings: [],
          evidence: [],
          freshness: { checkedAt: at, stale: true },
          nextCursor: cursor ? null : "next_2",
        },
      },
    });
  });
  await denyLocation(page);
  await page.goto("/map");
  await expect(page.getByText(/Không tải được dữ liệu bản đồ/)).toBeVisible();
  await expect(page.locator(".leaflet-marker-icon[title]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Gần tôi" })).toBeDisabled();
  await page.getByLabel("Ngày diễn ra").fill("2027-01-02");
  await page.getByRole("button", { name: "Thử tải lại bản đồ" }).click();
  await expect(page.locator(".leaflet-marker-icon[title]")).toHaveCount(2);
  await expect(page.getByLabel("Ngày diễn ra")).toHaveValue("2027-01-02");
  await expect(page.getByRole("button", { name: "Gần tôi" })).toBeEnabled();
  expect(seen).toEqual([undefined, "next_2", "next_2"]);
  expect(requests()).toBe(1);
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-requested",
    "yes",
  );
});

test("late GPS cannot override a manual filter, and OSM pin credit needs no tiles", async ({
  page,
}) => {
  const events = [
    fixture("osm", {
      location: {
        latitude: 21,
        longitude: 105,
        sourceUrl: "https://www.openstreetmap.org/way/242518341",
        verifiedAt: at,
      },
    }),
    items[2],
  ];
  await setup(page, events);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (accept: PositionCallback) => {
          document.body.dataset.requested = "yes";
          window.addEventListener(
            "fixture-fix",
            () =>
              accept({
                coords: { latitude: 21, longitude: 105 },
              } as GeolocationPosition),
            { once: true },
          );
        },
      },
    });
  });
  let tiles = 0;
  await page.route("https://tile.openstreetmap.org/**", (r) => {
    tiles++;
    return r.abort();
  });
  await page.goto("/map");
  await expect(
    page.getByRole("link", { name: /OpenStreetMap contributors/ }),
  ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  await page.getByRole("button", { name: "Gần tôi" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-requested", "yes");
  await page.getByRole("searchbox").fill("danang");
  await page.evaluate(() => window.dispatchEvent(new Event("fixture-fix")));
  await expect(page.locator("#map-list article")).toHaveCount(1);
  await expect(page.locator("#map-list")).toContainText("TEST FIXTURE far");
  await expect(page.getByRole("button", { name: "Gần tôi" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(tiles).toBe(0);
});

test("city label stays readable when a cluster covers the city anchor", async ({
  page,
}) => {
  const location = {
    latitude: 21.0245,
    longitude: 105.84117,
    sourceUrl,
    verifiedAt: at,
  };
  await setup(page, [
    fixture("one", { location }),
    fixture("two", { location }),
  ]);
  await page.goto("/map");
  const marker = page.locator('.leaflet-marker-icon[title="2 sự kiện"]');
  await expect(marker).toBeVisible();
  const label = page
    .locator(".leaflet-marker-icon")
    .getByText("Hà Nội", { exact: true });
  await expect(label).toBeVisible();
  const a = await marker.boundingBox(),
    b = await label.boundingBox();
  expect(a!.y + a!.height <= b!.y || b!.y + b!.height <= a!.y).toBe(true);
});

test("Sprint 7 map highlights clusters, restores list, expands, and preserves rows offline", async ({
  page,
  context,
}) => {
  const requests = await setup(page);
  await page.goto("/map?eventId=far");
  await expect(page.locator("main aside img")).toBeVisible();
  await page.getByRole("button", { name: "Xem toàn quốc" }).click();
  await page.locator("#map-list article").first().hover();
  await expect(
    page.locator('[data-kind="cluster"][data-highlight="true"]'),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Danh sách", exact: true }).click();
  await expect(page.locator(".leaflet-container")).toHaveCount(0);
  await page.getByRole("button", { name: "Bản đồ", exact: true }).click();
  await expect(page.locator("#map-list")).not.toBeVisible();
  await page.getByRole("button", { name: "Toàn màn hình" }).click();
  await expect(page.locator('[data-full="true"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-full="true"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Kết hợp" }).click();
  await context.setOffline(true);
  await expect(page.getByText(/Đang ngoại tuyến/)).toBeVisible();
  await expect(page.locator("#map-list article")).toHaveCount(4);
  await context.setOffline(false);
  expect(requests()).toBe(1);
});
test("Sprint 7 drag sheet handle in either direction", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.goto("/map");
  const handle = page.locator('[aria-controls="map-list"]');
  for (const delta of [64, -64]) {
    await handle.scrollIntoViewIfNeeded();
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 16);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + 16 + delta, { steps: 4 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute("aria-expanded", String(delta < 0));
  }
});
