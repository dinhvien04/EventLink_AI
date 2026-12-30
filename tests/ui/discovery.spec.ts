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
