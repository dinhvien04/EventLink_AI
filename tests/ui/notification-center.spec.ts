import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { defaultNotificationPreferences, type NotificationInbox } from "../../src/contracts/notifications";

const stamp="2026-12-28T02:00:00.000Z";
// Synthetic browser fixture; never used as a production inbox or actual artist follow.
const makeInbox=():NotificationInbox=>({mode:"smart",unreadCount:1,unreadCountExact:true,preferences:defaultNotificationPreferences(),artistFollows:[],
 notifications:[{id:"test-inbox-one",kind:"PRICE_CHANGED",title:"SYNTHETIC concert",eventId:null,offerId:null,watchId:null,artistName:null,
 oldValue:"100000–100000 VND",newValue:"150000–150000 VND",observedAt:stamp,createdAt:stamp,readAt:null,channel:"in_app",deliveryStatus:"stored",
 evidence:[{id:"proof",title:"Synthetic proof",url:"https://example.test/source",sourceType:"official_organizer",retrievedAt:stamp,claim:"ticket_offer",excerpt:"Synthetic",limitations:"Test fixture only"}]}]});

test("bell shows server unread count, confirmed read, each opt-in and explicit artist follow",async({page})=>{
 const inbox=makeInbox();let rejectRead=true;let reads=0;
 await page.route("**/api/notifications",async route=>{
  const request=route.request();
  if(request.method()==="PATCH"){
   const body=request.postDataJSON();
   if(body.action==="read"){reads++;
    if(rejectRead){await route.fulfill({status:503,json:{ok:false,error:{code:"WORKSPACE_UNAVAILABLE",message:"test error"}}});return;}
    expect(body.id).toBe("test-inbox-one");inbox.notifications[0].readAt=stamp;inbox.unreadCount=0;
    await route.fulfill({json:{ok:true,data:{notification:{id:body.id,readAt:stamp}}}});return;}
   expect(body.consent).toBe(true);
   if(body.action==="preference"){expect(body.kind).toBe("PRICE_CHANGED");inbox.preferences!.PRICE_CHANGED={enabled:body.enabled,updatedAt:stamp};}
   if(body.action==="artist"){expect(body.name).toBe("Hòa");inbox.artistFollows=[{name:body.name,enabled:body.enabled,updatedAt:stamp}];}
   await route.fulfill({json:{ok:true,data:{preferences:inbox.preferences,artistFollows:inbox.artistFollows}}});return;
  }
  await route.fulfill({json:{ok:true,data:inbox}});
 });
 await page.goto("/");
 const bell=page.getByRole("button",{name:"Thông báo, 1 chưa đọc"});await expect(bell).toBeVisible();await bell.click();
 const modal=page.getByRole("dialog",{name:"Thông báo"});await expect(modal).toBeVisible();
 await expect(modal.getByText("SYNTHETIC concert")).toBeVisible();
 await modal.getByRole("button",{name:"Đánh dấu đã đọc"}).click();
 await expect(modal.getByRole("alert")).toBeVisible();
 await expect(modal.getByRole("button",{name:"Đánh dấu đã đọc"})).toBeVisible();
 rejectRead=false;
 await modal.getByRole("button",{name:"Đánh dấu đã đọc"}).click();
 await expect(modal.getByText("Đã đọc",{exact:true})).toBeVisible();
 expect(reads).toBe(2);
 await modal.getByRole("button",{name:"Cài đặt"}).click();
 const price=modal.getByRole("button",{name:"Giá vé thay đổi Tắt"});
 await expect(price).toHaveAttribute("aria-pressed","false");await price.click();
 await expect(modal.getByRole("button",{name:"Giá vé thay đổi Bật"})).toHaveAttribute("aria-pressed","true");
 await modal.getByRole("button",{name:"Giá vé thay đổi Bật"}).click();
 await expect(price).toHaveAttribute("aria-pressed","false");
 await modal.getByLabel("Tên nghệ sĩ chính xác").fill("Hòa");
 await modal.getByRole("button",{name:"Theo dõi",exact:true}).click();
 await expect(modal.getByRole("button",{name:"Hòa Bỏ theo dõi"})).toBeVisible();
 const axe=await new AxeBuilder({page}).include(".notification-dialog").analyze();
 expect(axe.violations).toEqual([]);
 await page.keyboard.press("Escape");await expect(modal).not.toBeVisible();
 await expect(page.getByRole("button",{name:"Thông báo, 0 chưa đọc"})).toBeFocused();
});

test("legacy mode remains honest; mobile center fits and preferences are unavailable",async({page})=>{
 await page.setViewportSize({width:320,height:740});
 const inbox={...makeInbox(),mode:"legacy",preferences:null,artistFollows:null,notifications:makeInbox().notifications.map(n=>({...n,kind:"STATUS_CHANGED"}))};
 await page.route("**/api/notifications",route=>route.fulfill({json:{ok:true,data:inbox}}));
 await page.goto("/");
 await page.getByRole("button",{name:"Thông báo, 1 chưa đọc"}).click();
 const modal=page.getByRole("dialog",{name:"Thông báo"});await expect(modal).toBeVisible();
 await modal.getByRole("button",{name:"Cài đặt"}).click();
 await expect(modal.getByText("Cài đặt chi tiết chưa khả dụng")).toBeVisible();
 await expect(modal.getByRole("link",{name:"Quản lý theo dõi"})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const bounds=await modal.boundingBox();expect(bounds!.width).toBeLessThanOrEqual(320);
 await modal.getByRole("button",{name:"Đóng thông báo"}).click();
 await expect(modal).not.toBeVisible();
});
