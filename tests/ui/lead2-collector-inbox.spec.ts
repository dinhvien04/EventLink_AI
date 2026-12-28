import { test, expect } from "@playwright/test";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { createDurableSmartNotificationStore } from "../workspace/sqlite-notification-store.ts";
import { configureWorkspaceDb, sql } from "../../src/server/db/client.ts";
import { configureSmartNotificationStore } from "../../src/server/notifications/port.ts";
import { neonSmartNotificationStoreFor } from "../../src/server/notifications/composition.ts";
import { createNotificationController } from "../../src/server/notifications/controller.ts";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import { fixtureEvent, fixturePage } from "../events/fixtures.ts";

// Synthetic provider boundary and test-only SQL repository, NOT real Neon or live data.
// Exercise one continuous collector -> DB -> detector -> real API -> rendered inbox.
test("collector-generated notification reaches the mobile inbox and read receipt persists",async({page})=>{
 const db=new SqliteWorkspace();
 const sourceId="lead2-browser-fixture",url="https://notice.fixture.example.org/sprint4",artist="Hòa";
 const env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"notice.fixture.example.org",EVENTLINK_SMART_NOTIFICATIONS_ENABLED:"1",
  EVENTLINK_SMART_NOTICE_SOURCE_APPROVALS:JSON.stringify([{sourceId,sourceUrl:url,propertyId:"fixture-show"}])};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);configureWorkspaceDb(db);configureSmartNotificationStore(createDurableSmartNotificationStore);
 const api=createNotificationController();
 let cookie:string|null=null;
 try{
  await page.setViewportSize({width:360,height:780});
  await page.route("**/api/notifications",async route=>{
   const req=route.request(),method=req.method() as "GET"|"POST"|"PATCH";
   const headers=new Headers(await req.allHeaders());if(cookie)headers.set("cookie",cookie);
   const response=await api[method](new Request(req.url(),{method,headers,...(method==="GET"?{}:{body:req.postData()??""})}));
   if(response.headers.has("set-cookie"))cookie=response.headers.get("set-cookie")!.split(";")[0];
   await route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
  });
  await page.goto("/");
  await page.getByRole("button",{name:/Thông báo,/}).click();
  const modal=page.getByRole("dialog",{name:"Thông báo"});
  await modal.getByRole("button",{name:"Cài đặt"}).click();
  await modal.getByRole("button",{name:"Mở cài đặt thông báo"}).click();
  await modal.getByRole("button",{name:"Concert mới trong danh mục của nghệ sĩ Tắt"}).click();
  await expect(modal.getByRole("button",{name:"Concert mới trong danh mục của nghệ sĩ Bật"})).toBeVisible();
  await modal.getByLabel("Tên nghệ sĩ chính xác").fill(artist);
  await modal.getByRole("button",{name:"Theo dõi",exact:true}).click();
  await expect(modal.getByRole("button",{name:"Hòa Bỏ theo dõi"})).toBeVisible();
  const at=new Date().toISOString();
  const title="SYNTHETIC sprint4 browser concert";
  await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)",sourceId,url,"event",at));
  const report=await runConcertSync(db,(source,options)=>collectConcertBatch(source,{...options,reader:async(u,budget)=>{
   budget.useRead();return fixturePage(fixtureEvent({"@type":"MusicEvent",name:title,
    startDate:new Date(Date.parse(at)+14*86400000).toISOString(),
    endDate:new Date(Date.parse(at)+14*86400000+7200000).toISOString(),
    identifier:{"@type":"PropertyValue",propertyID:"fixture-show",value:sourceId},
    performer:{"@type":"Person",name:artist},offers:{"@type":"Offer",name:"General",sku:"one",price:100000,priceCurrency:"VND",availability:"InStock"}
   }),u,at);
  }}),{now:()=>at});
  expect(report.status,JSON.stringify(report)).toBe("success");
  await modal.getByRole("button",{name:"Hộp thư"}).click();
  await modal.getByRole("button",{name:"Làm mới thông báo"}).click();
  await expect(modal.getByRole("link",{name:title})).toBeVisible();
  await expect(modal.getByText("Concert mới trong danh mục của nghệ sĩ",{exact:true})).toBeVisible();
  await expect(modal.getByText("1 chưa đọc",{exact:true})).toBeVisible();
  await modal.getByRole("button",{name:"Đánh dấu đã đọc"}).click();
  await expect(modal.getByText("Đã đọc",{exact:true})).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"Thông báo, 0 chưa đọc"}).click();
  await expect(modal.getByRole("link",{name:title})).toBeVisible();
  await expect(modal.getByText("Đã đọc",{exact:true})).toBeVisible();
 }finally{configureSmartNotificationStore(neonSmartNotificationStoreFor);db.close();
  for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;
 }
});
