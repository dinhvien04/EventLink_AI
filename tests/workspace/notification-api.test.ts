import { test } from "node:test";
import assert from "node:assert/strict";
import { configureWorkspaceDb, one } from "../../src/server/db/client.ts";
import { sessionFor, deleteWorkspace } from "../../src/server/db/session.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { addWatch, runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { createNotificationController, notificationMutation } from "../../src/server/notifications/controller.ts";
import { defaultNotificationPreferences } from "../../src/contracts/notifications.ts";
import type { NotificationSettingsResult } from "../../src/contracts/notifications.ts";
import type { SmartNotificationStore } from "../../src/server/notifications/port.ts";
import { isNotificationInbox, isNotificationSettings, applyInboxRead } from "../../src/lib/notifications.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture, officialEvidence, T0, tick } from "./fixtures.ts";

const url="https://eventlink.fixture.example.org/api/notifications";
const request=(cookie:string|null, method="GET", body?:unknown, suffix="",origin?:string)=>new Request(url+suffix,{
 method,headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{"content-type":"application/json"}),...(origin?{origin}:{})},
 ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
const data=async (response:Response)=>{const result=await response.json();assert.equal(result.ok,true);return result.data;};

test("actual legacy SQLite inbox, same-owner read and erasure; anonymous bell does not create a workspace",async()=>{
 const db=new SqliteWorkspace();configureWorkspaceDb(db);
 try {
  const api=createNotificationController(()=>null);
  const anonymous=await api.GET(request(null));
  assert.equal(anonymous.headers.get("set-cookie"),null);
  const anonymousData=await data(anonymous);
  assert.ok(isNotificationInbox(anonymousData));assert.equal(anonymousData.mode,"no_session");
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,0);
  const a=await sessionFor(request(null),db,T0), b=await sessionFor(request(null),db,T0);
  const cookieA=a.setCookie!.split(";")[0],cookieB=b.setCookie!.split(";")[0];
  await persistCatalogEvent(db,eventFixture(),T0);
  await addWatch(db,a.ownerId,{eventId:"event-fixture",consent:true},T0);
  const initial=await runWatchScheduler(db,async()=>({status:"UPCOMING_RELEASE",checkedAt:T0,evidence:[officialEvidence(T0)],releaseAt:tick(6)}),{now:()=>T0});
  assert.equal(initial.checked,1);
  await runWatchScheduler(db,async()=>({status:"AVAILABLE_VERIFIED",checkedAt:tick(6),evidence:[officialEvidence(tick(6))]}),{now:()=>tick(6)});
  const inbox=await data(await api.GET(request(cookieA)));
  assert.ok(isNotificationInbox(inbox));assert.equal(inbox.mode,"legacy");
  assert.equal(inbox.unreadCount,2);
  assert.equal(inbox.preferences,null);assert.equal(inbox.artistFollows,null);
  assert.equal(inbox.notifications[0].eventId,"event-fixture");
  assert.equal((await data(await api.GET(request(cookieB)))).unreadCount,0);
  const id=inbox.notifications[0].id;
  assert.equal((await api.PATCH(request(cookieB,"PATCH",{action:"read",id}))).status,404);
  assert.equal((await api.PATCH(request(cookieA,"PATCH",{action:"read",id},"","https://attacker.example"))).status,403);
  const receipt=await data(await api.PATCH(request(cookieA,"PATCH",{action:"read",id})));
  assert.equal(receipt.notification.id,id);
  const next=applyInboxRead(inbox,receipt.notification);
  assert.equal(next.unreadCount,1);
  assert.equal(applyInboxRead(next,receipt.notification).unreadCount,1);
  assert.equal((await data(await api.GET(request(cookieA)))).unreadCount,1);
  assert.equal((await api.PATCH(request(cookieA,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:true}))).status,503);
  assert.equal((await api.PATCH(request(cookieA,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:true}))).status,400);
  await deleteWorkspace(db,a.ownerId);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_notifications"))?.n,0);
 }finally{db.close();}
});

test("smart controller binds settings and artist consent to server owner and rejects arbitrary fields (test adapter only)",async()=>{
 const db=new SqliteWorkspace();configureWorkspaceDb(db);
 try {
  const settings=new Map<string,NotificationSettingsResult>();
  const get=(owner:string)=>{if(!settings.has(owner)) settings.set(owner,{preferences:defaultNotificationPreferences(),artistFollows:[]});return settings.get(owner)!;};
  const store:SmartNotificationStore={
    async list(owner){return {...get(owner),notifications:[],unreadCount:0};},
    async markRead(){throw new Error("not used");},
    async setPreference(owner,x,now){const model=get(owner);model.preferences[x.kind]={enabled:x.enabled,updatedAt:now};return model;},
    async setArtistFollow(owner,x,now){const model=get(owner);model.artistFollows=[{name:x.name,enabled:x.enabled,updatedAt:now}];return model;},
    async enqueueEligible(){throw new Error("public controller must never enqueue");},
  };
  const api=createNotificationController(()=>store);
  const a=await sessionFor(request(null),db,T0),b=await sessionFor(request(null),db,T0);
  const ca=a.setCookie!.split(";")[0],cb=b.setCookie!.split(";")[0];
  const enabled=await data(await api.PATCH(request(ca,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:true})));
  assert.ok(isNotificationSettings(enabled));assert.equal(enabled.preferences.PRICE_CHANGED.enabled,true);
  assert.equal((await data(await api.GET(request(cb)))).preferences.PRICE_CHANGED.enabled,false);
  const follow=await data(await api.PATCH(request(ca,"PATCH",{action:"artist",name:"Hòa",enabled:true,consent:true})));
  assert.equal(follow.artistFollows[0].name,"Hòa");
  assert.deepEqual((await data(await api.GET(request(cb)))).artistFollows,[]);
  for(const body of [
   {action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:false},
   {action:"preference",kind:"STATUS_CHANGED",enabled:true,consent:true},
   {action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:true,ownerId:b.ownerId},
   {action:"enqueue",eventId:"anything"},
   {action:"artist",name:"Hòa; other",enabled:true,consent:true},
  ]) assert.equal((await api.PATCH(request(ca,"PATCH",body))).status,400);
  assert.equal((await api.GET(request(ca,"GET",undefined,"?ownerId="+b.ownerId))).status,400);
  assert.equal((await api.PATCH(request(ca,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:false,consent:true}))).status,200);
  assert.equal((await data(await api.GET(request(ca)))).preferences.PRICE_CHANGED.enabled,false);
  assert.equal(settings.get(b.ownerId)?.preferences.PRICE_CHANGED.enabled,false);
 }finally{db.close();}
});

test("notification input validation and response guards distinguish unavailable from empty, reject inconsistent counts",()=>{
 assert.throws(()=>notificationMutation({action:"read",id:"x",ownerId:"someone"}));
 assert.throws(()=>notificationMutation({action:"artist",name:" ",enabled:true,consent:true}));
 assert.deepEqual(notificationMutation({action:"artist",name:" Hòa ",enabled:true,consent:true}),{action:"artist",name:"Hòa",enabled:true,consent:true});
 const missing={mode:"no_session",notifications:[],unreadCount:null,unreadCountExact:false,preferences:null,artistFollows:null};
 assert.ok(isNotificationInbox(missing));assert.equal(isNotificationInbox({...missing,unreadCount:0}),false);
 assert.equal(isNotificationInbox({mode:"smart",notifications:[],unreadCount:0,unreadCountExact:true,preferences:null,artistFollows:null}),false);
});
