import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Event, Evidence, TicketOffer } from "../../src/contracts/eventlink";
import type { ConcertItem } from "../../src/lib/concerts";
const now = Date.now(), ts = new Date(now - 30_000).toISOString(), future = new Date(now + 86400000 * 14).toISOString();
const url = "https://synthetic.example.org/test";
function item(i: number, verified = true, priced = true): ConcertItem {
  const title = "SYNTHETIC UI fixture " + i;
  const identity: Evidence = { id:"identity-"+i, url, title, sourceType: "official_organizer", claim:"event_identity", excerpt:"name="+title+"; startDate="+future, retrievedAt:ts, limitations:"Test only" };
  const price: Evidence = {...identity,id:"price-"+i,claim:"ticket_offer",excerpt:"TEST fixture price"};
  const status: Evidence = {...identity,id:"status-"+i,claim:"ticket_status",excerpt:"TEST fixture inventory"};
  const offer: TicketOffer = {id:"offer-"+i,category:"TEST GA",currency:priced?"VND":null,priceMin:priced?100000:null,priceMax:priced?100000:null,status:priced?"AVAILABLE_VERIFIED":"UNKNOWN",checkedAt:ts,evidenceIds:priced?[price.id,status.id]:[],bookingUrl:null,seatingType:"unknown"};
  const event: Event = {id:"test-event-"+i,title,category:"concert",organizer:null,startsAt:future,endsAt:null,timezone:"Asia/Ho_Chi_Minh",venue:"TEST hall",city:"Hà Nội",country:"VN",officialUrl:verified?url:null,evidence:verified?[identity,price,status]:[],offers:[offer],accessibility:{status:"unknown",details:null,evidenceIds:[]}};
  return {event,artistNames:["SYNTHETIC artist"],onSaleAt:null,lastSyncedAt:ts};
}
const response = (items:ConcertItem[], nextCursor:string|null=null)=>({ok:true,data:{items,nextCursor,lastSuccessfulSyncAt:ts}});
test("Discover reads persisted concert preview, no auto provider call; explicit search filters and local pagination",async({page})=>{
  const calls:string[]=[];
  await page.route("**/api/concerts?*", r=>{
    calls.push("catalog");
    expect(new URL(r.request().url()).searchParams.get("limit")).toBe("6");
    expect(r.request().method()).toBe("GET");
    return r.fulfill({json:response([item(1),item(2,false,false)],"next")});
  });
  const events = Array.from({length:8},(_,i)=>item(i+1,i!==7,i!==7).event);
  await page.route("**/api/events/search",r=>{
    calls.push("search");
    return r.fulfill({json:{ok:true,data:{events,evidence:[],warnings:[],persistedEventIds:[events[0].id],freshness:{checkedAt:ts,stale:false}}}});
  });
  await page.goto("/");
  const catalog=page.getByRole("region",{name:"Danh mục concert đã lưu"});
  await expect(catalog.locator(".discovery-catalog-row")).toHaveCount(2);
  await expect(catalog.getByText("Nguồn sự kiện đã xác minh",{exact:true})).toHaveCount(1);
  await expect(catalog.getByText("Nguồn sự kiện chưa xác minh",{exact:true})).toHaveCount(1);
  await expect(catalog.getByText("Chưa rõ giá",{exact:true})).toBeVisible();
  expect(calls).toEqual(["catalog"]);
  await page.getByRole("button",{name:"Tìm sự kiện",exact:true}).click();
  await expect(page.locator(".event-card")).toHaveCount(6);
  await page.getByRole("button",{name:"Trang tiếp"}).click();
  await expect(page.locator(".event-card")).toHaveCount(2);
  await expect(page.getByRole("heading",{name:events[7].title})).toBeVisible();
  await page.getByLabel("Nguồn sự kiện",{exact:true}).selectOption("unverified");
  await expect(page.locator(".event-card")).toHaveCount(1);
  await page.getByLabel("Ngân sách vé (VND)").selectOption("100000");
  await expect(page.getByText("Không có kết quả theo bộ lọc")).toBeVisible();
  await page.getByRole("button",{name:"Đặt lại lọc"}).first().click();
  await expect(page.locator(".event-card")).toHaveCount(6);
  expect(calls).toEqual(["catalog","search"]);
});
test("Concert page refinements keep opaque pagination on empty matches; mobile and bilingual axe",async({page})=>{
  await page.setViewportSize({width:360,height:820});
  const cursors:(string|null)[]=[];
  await page.route("**/api/concerts?*",r=>{
    const q=new URL(r.request().url()).searchParams;
    cursors.push(q.get("cursor"));
    return r.fulfill({json:q.get("cursor")?response([item(2)]):response([item(1,false,false)],"opaque-next")});
  });
  await page.goto("/concerts");
  await expect(page.locator(".concert-card")).toHaveCount(1);
  await page.getByLabel("Nguồn sự kiện",{exact:true}).selectOption("verified");
  await expect(page.getByText("Không có concert phù hợp trên trang này")).toBeVisible();
  await expect(page.getByRole("button",{name:"Trang tiếp"})).toBeEnabled();
  await page.getByRole("button",{name:"Trang tiếp"}).click();
  await expect(page.getByRole("heading",{name:"SYNTHETIC UI fixture 2"})).toBeVisible();
  await expect(page.locator(".concert-card").getByText("Đã xác minh còn vé",{exact:true})).toBeVisible();
  expect(cursors).toEqual([null,"opaque-next"]);
  await page.getByRole("button",{name:/Chuyển sang tiếng Anh/}).click();
  await expect(page.getByText("Filter this page",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const scan=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(scan.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
});

test("Discover uses the all-category catalog without a provider search",async({page})=>{
 const event={...item(3).event,category:"education",title:"SYNTHETIC public workshop"};
 let paid=0;
 await page.route("**/api/events/search",r=>{paid++;return r.abort();});
 await page.route("**/api/catalog/events?*",r=>r.fulfill({json:{ok:true,data:{searchSource:"catalog",events:[event],evidence:event.evidence,persistedEventIds:[event.id],warnings:["CATALOG_SNAPSHOT"],freshness:{checkedAt:ts,stale:true},nextCursor:null}}}));
 await page.goto("/");
 await expect(page.getByRole("region",{name:"Danh mục sự kiện đã lưu"}).getByRole("heading",{name:event.title})).toBeVisible();
 expect(paid).toBe(0);
});

test("V4 catalog keeps earlier dates on retry, de-duplicates ids and resets cursor on topic change",async({page})=>{
 const paths:string[]=[];
 let attempts=0;
 await page.route("**/api/events/search",r=>{paths.push("search");return r.abort()});
 await page.route("**/api/catalog/events?*",r=>{
   const q=new URL(r.request().url()).searchParams;
   const topic=q.get("categories"),cursor=q.get("cursor");
   paths.push([topic,cursor].join("/"));
   if(cursor&&attempts++===0)return r.fulfill({status:503,json:{ok:false,error:{code:"TEMPORARY",message:"Test only"}}});
   const events=topic?[item(3).event]:cursor?[item(1).event,item(2).event]:[item(1).event];
   return r.fulfill({json:{ok:true,data:{searchSource:"catalog",events,evidence:[],persistedEventIds:events.map(e=>e.id),warnings:[],freshness:{checkedAt:ts,stale:true},nextCursor:topic||cursor?null:"date+2/"}}});
 });
 await page.goto("/");
 const rows=page.locator(".discovery-catalog-row");
 await expect(rows).toHaveCount(1);
 await page.getByRole("button",{name:"Xem thêm lịch"}).click();
 await expect(rows).toHaveCount(1);
 await page.locator(".calendar").getByRole("button",{name:/Thử lại/}).click();
 await expect(rows).toHaveCount(2);
 await page.locator(".catalog-tabs").getByRole("button",{name:"Âm nhạc"}).click();
 await expect(rows).toHaveCount(1);
 await expect(rows.first()).toContainText(item(3).event.title);
 expect(paths).toEqual(["/","/date+2/","/date+2/","concert/"]);
});

test("V4 mobile stages, artwork, demo pass and return to Discover",async({page})=>{
 await page.setViewportSize({width:360,height:800});
 const one=item(1).event,two={...item(2).event,category:"sports"};
 const errors:string[]=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/api/catalog/events?*",r=>r.fulfill({json:{ok:true,data:{searchSource:"catalog",events:[one,two],evidence:[],persistedEventIds:[one.id,two.id],warnings:[],freshness:{checkedAt:ts,stale:true},nextCursor:null}}}));
 await page.route("**/api/events/"+one.id,r=>r.fulfill({json:{ok:true,data:{event:one}}}));
 await page.goto("/");
 for(const message of ["Sắc màu","Bứt phá","Đêm nhạc"]){
   await page.getByRole("button",{name:"Cảnh sau"}).click();
   await expect(page.locator("h1")).toContainText(message);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
 }
 const checkNames=async()=>expect((await new AxeBuilder({page}).withRules(["label-content-name-mismatch"]).analyze()).violations).toEqual([]);
 await checkNames();
 await page.locator(".reel-item").first().click();
 await page.getByRole("button",{name:"Xem vé 3D"}).click();
 const dialog=page.getByRole("dialog");
 await expect(dialog).toContainText("Không dùng để vào cửa");
 await checkNames();
 await dialog.getByRole("button",{name:"Lật mặt sau",exact:true}).click();
 await expect(dialog.getByRole("button",{name:"Xem mặt trước",exact:true})).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(dialog).not.toBeVisible();
 await page.getByRole("link",{name:"Quay lại khám phá"}).click();
 await expect(page.locator(".reel-item")).toHaveCount(2);
 await page.getByRole("button",{name:"Tiết kiệm dữ liệu"}).click();
 await expect(page.locator(".reel-item, .calendar-thumb, .discover-hero canvas")).toHaveCount(0);
 await expect(page.locator(".discovery-catalog-row")).toHaveCount(2);
 expect(errors).toEqual([]);
});

test("V4 restores the search draft, applied refinements, page and scroll without another search", async ({page}) => {
  const events = Array.from({length: 10}, (_, i) => item(i).event);
  let searches = 0;
  await page.route("**/api/catalog/events?*", r => r.fulfill({json: {ok: true, data: {
    events: [], evidence: [], warnings: [], freshness: {checkedAt: ts, stale: false}, nextCursor: null,
  }}}));
  await page.route("**/api/events/search", r => {
    searches++;
    return r.fulfill({json: {ok: true, data: {
      events, evidence: [], warnings: [], freshness: {checkedAt: ts, stale: false},
    }}});
  });
  await page.route("**/api/events/test-event-8", r => r.fulfill({json: {ok: true, data: {event: events[8]}}}));
  await page.goto("/");
  const keyword = page.getByPlaceholder("Tên sự kiện, nghệ sĩ…");
  await keyword.fill("Hòa nhạc");
  await page.getByPlaceholder("Toàn quốc").fill("Hà Nội");
  await page.getByText("Bộ lọc nâng cao").click();
  await page.getByPlaceholder("100000").fill("300000");
  await page.getByRole("button", {name: "Tìm sự kiện", exact: true}).click();
  await page.getByLabel("Nguồn sự kiện", {exact: true}).selectOption("verified");
  await page.getByRole("button", {name: "Trang tiếp"}).click();
  const link = page.getByRole("link", {name: events[8].title});
  await link.evaluate(el => el.scrollIntoView({block: "center"}));
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(0);
  await link.click();
  await page.getByRole("link", {name: "Quay lại khám phá"}).click();
  await expect(keyword).toHaveValue("Hòa nhạc");
  await expect(page.getByPlaceholder("Toàn quốc")).toHaveValue("Hà Nội");
  await expect(page.getByPlaceholder("100000")).toHaveValue("300000");
  await expect(page.getByLabel("Nguồn sự kiện", {exact: true})).toHaveValue("verified");
  await expect(page.locator(".concert-pagination")).toContainText("Trang 2/2");
  await expect(link).toBeInViewport();
  await expect(link).toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  expect(searches).toBe(1);
});

test("V4 browser Back keeps topic, loaded rows, scroll and opaque next cursor", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const paths: string[] = [];
  await page.route("**/api/catalog/events?*", r => {
    const q = new URL(r.request().url()).searchParams;
    const topic = q.get("categories"), cursor = q.get("cursor");
    paths.push([topic, cursor].join("/"));
    const events = Array.from({length: 4}, (_, i) => item(i + (cursor === "p+2/" ? 4 : cursor ? 8 : 0)).event);
    return r.fulfill({json: {ok: true, data: {
      events, evidence: [], warnings: [], freshness: {checkedAt: ts, stale: true},
      nextCursor: !cursor ? "p+2/" : cursor === "p+2/" ? "p+3/" : null,
    }}});
  });
  await page.route("**/api/events/test-event-6", r => r.fulfill({json: {ok: true, data: {event: item(6).event}}}));
  await page.goto("/");
  const rows = page.locator(".discovery-catalog-row");
  await expect(rows).toHaveCount(4);
  const tab = page.locator(".catalog-tabs").getByRole("button", {name: "Âm nhạc"});
  await tab.click();
  const more = page.getByRole("button", {name: "Xem thêm lịch"});
  await more.click();
  await expect(rows).toHaveCount(8);
  const link = rows.nth(6).getByRole("link", {name: "Chi tiết sự kiện"});
  await link.evaluate(el => {
    el.scrollIntoView({block:"center", behavior:"instant"});
    // Lazy layout and Playwright actionability can scroll again before activation.
    // Capture the actual departure position independently of the app's saved state.
    el.addEventListener("click", () => sessionStorage.setItem("test:departure", String(scrollY)),
      {capture:true, once:true});
  });
  await link.click();
  await expect(page.locator("#event-name")).toBeVisible();
  const y = await page.evaluate(() => Number(sessionStorage.getItem("test:departure")));
  expect(y).toBeGreaterThan(0);
  await page.goBack();
  await expect(tab).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(8);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  await more.click();
  await expect(rows).toHaveCount(12);
  expect(paths).toEqual(["/", "concert/", "concert/p+2/", "concert/p+3/"]);
});

for (const path of ["/concerts", "/concerts/calendar"]) {
  test(`V4 returns to ${path} with the same cursor stack and draft`, async ({page}) => {
    const cursors: (string | null)[] = [];
    await page.route("**/api/concerts?*", r => {
      const cursor = new URL(r.request().url()).searchParams.get("cursor");
      cursors.push(cursor);
      return r.fulfill({json: cursor ? response([item(2)]) : response([item(1)], "page+2/")});
    });
    await page.route("**/api/events/test-event-2", r => r.fulfill({json: {ok: true, data: {event: item(2).event}}}));
    await page.goto(path);
    const keyword = page.getByLabel("Nghệ sĩ hoặc tên concert");
    await expect(page.getByRole("button", {name: "Trang tiếp"})).toBeEnabled();
    await keyword.fill("nhạc");
    await page.getByRole("button", {name: "Lọc concert"}).click();
    await page.getByRole("button", {name: "Trang tiếp"}).click();
    const source = page.getByLabel("Nguồn sự kiện", {exact: true});
    await source.selectOption("verified");
    await keyword.fill("nhạc trẻ");
    // The featured concert has the same title but jumps to the card on this page.
    const detailLink = (id: number) => page.getByRole("link", {name: item(id).event.title})
      .and(page.locator('a[href="/events/' + item(id).event.id + '"]')).first();
    await expect(detailLink(2)).toBeVisible();
    await detailLink(2).click();
    await expect(page.locator("#event-name")).toBeVisible();
    await page.getByRole("link", {name: /Quay lại/}).click();
    await expect(page).toHaveURL(path);
    await expect(keyword).toHaveValue("nhạc trẻ");
    await expect(source).toHaveValue("verified");
    await expect(page.locator(".concert-pagination")).toContainText("Trang 2");
    await page.getByRole("button", {name: "Trang trước"}).click();
    await expect(detailLink(1)).toBeVisible();
    expect(cursors).toEqual([null, null, "page+2/", null]);
  });
}

test("V4 detail skeleton, empty offers, responsive pass and live motion preference", async ({page}) => {
  const event = {...item(1).event, title: "Đêm nhạc mùa hạ tại Nhà hát Lớn Hà Nội cùng những người bạn", offers: []};
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/events/" + event.id, async r => {
    await ready;
    await r.fulfill({json: {ok: true, data: {event}}});
  });
  await page.goto("/events/" + event.id);
  await expect(page.locator(".event-loading.detail")).toBeVisible();
  const open = page.getByRole("button", {name: "Xem vé 3D"});
  await expect(open).toHaveCount(0);
  release();
  await expect(page.getByText(/Chưa có thông tin loại vé/)).toBeVisible();
  const dialog = page.getByRole("dialog");
  const ticket = dialog.locator("button[aria-describedby='pass-notice']");
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
    await page.setViewportSize({width, height});
    await expect(page.locator("#event-name")).toHaveText(event.title);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await open.click();
    await expect(dialog.getByText("Vé minh họa · Không dùng để vào cửa")).toBeInViewport();
    await expect(ticket).toBeInViewport({ratio: 0.99});
    expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByRole("button", {name: "Xem mặt trước", exact: true})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
  }
  await open.click();
  await ticket.hover({position: {x: 45, y: 65}});
  const tilt = () => ticket.evaluate(el => el.style.getPropertyValue("--tilt"));
  await expect.poll(tilt).toMatch(/^-[\d.]+deg$/);
  await page.emulateMedia({reducedMotion: "reduce"});
  await expect.poll(tilt).toBe("");
  await ticket.hover({position: {x: 80, y: 90}});
  await ticket.click();
  await expect(dialog.getByRole("button", {name: "Xem mặt trước", exact: true})).toBeVisible();
  expect(await tilt()).toBe("");
  expect(await ticket.evaluate(el => el.getAnimations({subtree: true}).length)).toBe(0);
});

test.describe("V4 touch ticket", () => {
  test.use({hasTouch: true, viewport: {width: 390, height: 844}});
  test("one swipe flips once, tap flips back and cancellation resets", async ({page}) => {
    const event = item(1).event;
    await page.route("**/api/events/" + event.id, r => r.fulfill({json: {ok: true, data: {event}}}));
    await page.goto("/events/" + event.id);
    await page.getByRole("button", {name: "Xem vé 3D"}).tap();
    const dialog = page.getByRole("dialog");
    const ticket = dialog.locator("button[aria-describedby='pass-notice']");
    const box = (await ticket.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const drag = async (finish: "touchCancel" | "touchEnd") => {
      const y = box.y + box.height / 2;
      await session.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x: box.x + box.width * .8, y}]});
      await session.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x: box.x + box.width * .2, y}]});
      await session.send("Input.dispatchTouchEvent", {type: finish, touchPoints: []});
    };
    await drag("touchCancel");
    await expect(ticket).not.toHaveAttribute("data-dragging", "true");
    await expect(dialog.getByRole("button", {name: "Lật mặt sau", exact: true})).toBeVisible();
    await drag("touchEnd");
    await expect(dialog.getByRole("button", {name: "Xem mặt trước", exact: true})).toBeVisible();
    await ticket.tap();
    await expect(dialog.getByRole("button", {name: "Lật mặt sau", exact: true})).toBeVisible();
  });
});

test("V4 empty catalog helps clear a topic or return to the search field", async ({page}) => {
  await page.route("**/api/catalog/events?*", r => r.fulfill({json: {ok: true, data: {
    events: [], evidence: [], warnings: [], freshness: {checkedAt: ts, stale: false}, nextCursor: null,
  }}}));
  await page.goto("/");
  await page.locator(".catalog-tabs").getByRole("button", {name: "Âm nhạc"}).click();
  await page.getByRole("button", {name: "Xem tất cả chủ đề"}).click();
  await expect(page.locator(".catalog-tabs [aria-pressed=true]")).toHaveText("Tất cả");
  await page.getByRole("button", {name: "Tìm bằng từ khóa"}).click();
  await expect(page.getByPlaceholder("Tên sự kiện, nghệ sĩ…")).toBeFocused();
});
