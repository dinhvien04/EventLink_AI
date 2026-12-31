import { test, expect, type Route } from "@playwright/test";
import type { Event } from "../../src/contracts/eventlink";

// Local transport fixtures only. Do not replace the production smoke target with test records.
const now = "2030-01-01T06:00:00.000Z";
const show: Event = {
  id: "event_" + "a".repeat(24), title: "QA concert", category: "concert", organizer: null,
  startsAt: "2030-01-02T13:00:00.000Z", endsAt: null, timezone: "Asia/Ho_Chi_Minh",
  venue: "QA Hall", city: "Hà Nội", country: "VN", officialUrl: null,
  offers: [], evidence: [], accessibility: {status:"unknown",details:null,evidenceIds:[]},
};
function listing(route: Route, events: Event[], nextCursor: string | null = null) {
  return route.fulfill({json:{ok:true,data:{
    events, persistedEventIds:events.map(e=>e.id), nextCursor, warnings:[], evidence:[],
    freshness:{checkedAt:now,stale:true}, searchSource:"catalog",
  }}});
}
const down = (route: Route) => route.fulfill({
  status:503, json:{ok:false,error:{code:"SERVICE_UNAVAILABLE",message:"QA internal diagnostic"}},
});

test.beforeEach(async ({page}) => {
  await page.clock.setFixedTime(new Date(now));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.addInitScript(() => {
    const track = () => sessionStorage.setItem("qa-gps","requested");
    Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition:track,watchPosition:track}});
  });
});

test("S6 map 503: delayed data, keyboard retry, empty points and Back preserve manual search without GPS", async ({page}) => {
  await page.setViewportSize({width:320,height:780});
  const release = Promise.withResolvers<void>();
  const requests: unknown[] = [];
  let catalog = 0;
  await page.route("**/api/catalog/events?*", r => {
    catalog++;
    return listing(r,[show,{...show,id:"event_"+"b".repeat(24),title:"Other",city:"Huế"}]);
  });
  await page.route("**/api/catalog/map", async r => {
    requests.push(r.request().postDataJSON());
    if (requests.length === 1) {
      await release.promise;
      return down(r);
    }
    return listing(r,[]);
  });
  await page.route("**/api/events/" + show.id, r => r.fulfill({json:{ok:true,data:{event:show}}}));
  await page.goto("/map");
  const list = page.locator("#map-list");
  try {
    await expect(list.getByRole("status")).toContainText("Đang tải");
    await expect(list.getByRole("article")).toHaveCount(2);
    await page.getByRole("searchbox").fill("ha noi");
  } finally { release.resolve(); }
  await expect(page.getByText(/Không tải được dữ liệu bản đồ/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText("QA internal diagnostic");
  await expect(page.getByRole("button",{name:"Gần tôi"})).toBeDisabled();
  await expect(list.getByRole("article")).toHaveCount(1);
  await page.getByRole("button",{name:/Chuyển sang tiếng Anh/}).click();
  await page.getByRole("button",{name:"Retry map"}).press("Enter");
  await expect(page.getByText(/Map data unavailable/)).toHaveCount(0);
  await expect(page.locator(".leaflet-marker-icon[title]")).toHaveCount(0);
  const box = {bbox:[101,6,118,24],limit:20};
  expect(requests).toEqual([box,box]);
  await list.getByRole("link",{name:/Details/}).click();
  await expect(page).toHaveURL(new RegExp("/events/" + show.id));
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("ha noi");
  await expect(list.getByRole("article")).toHaveCount(1);
  await expect(list).toContainText(show.title);
  expect(catalog).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem("qa-gps"))).toBeNull();
});

test("S6 map retry resumes the failed marker cursor without dropping or duplicating catalog rows", async ({page}) => {
  const cursors: (string | null)[] = [];
  let reads = 0;
  const point = {latitude:21,longitude:105,sourceUrl:"https://example.org/test",verifiedAt:now};
  const mapped = {...show,location:point};
  await page.route("**/api/catalog/events?*", r => {
    reads++;
    return listing(r,[show]);
  });
  await page.route("**/api/catalog/map", r => {
    cursors.push(r.request().postDataJSON().cursor ?? null);
    if (cursors.length === 1) return listing(r,[mapped],"QA_page2");
    if (cursors.length === 2) return down(r);
    return listing(r,[mapped,{...mapped,id:"event_"+"c".repeat(24),title:"QA second show",
      startsAt:"2030-01-03T13:00:00.000Z"}]);
  });
  await page.goto("/map");
  const retry = page.getByRole("button",{name:"Thử tải lại bản đồ"});
  await expect(retry).toBeVisible();
  await expect(page.locator("#map-list article")).toHaveCount(1);
  await retry.click();
  await expect(page.locator("#map-list article")).toHaveCount(2);
  await expect(retry).toHaveCount(0);
  expect(cursors).toEqual([null,"QA_page2","QA_page2"]);
  expect(reads).toBe(1);
  expect(await page.evaluate(()=>sessionStorage.getItem("qa-gps"))).toBeNull();
});
