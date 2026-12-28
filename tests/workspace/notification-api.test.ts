import { test } from "node:test";
import assert from "node:assert/strict";
import { configureWorkspaceDb, one } from "../../src/server/db/client.ts";
import { sessionFor, deleteWorkspace } from "../../src/server/db/session.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { addWatch, runWatchScheduler } from "../../src/server/watchlist/index.ts";
import { createNotificationController, notificationMutation } from "../../src/server/notifications/controller.ts";
import "../../src/server/notifications/composition.ts";
import { createDurableSmartNotificationStore } from "./sqlite-notification-store.ts";
import { isNotificationInbox, isNotificationSettings, applyInboxRead } from "../../src/lib/notifications.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture, officialEvidence, T0, tick } from "./fixtures.ts";

const url="https://eventlink.fixture.example.org/api/notifications";
const request=(cookie:string|null, method="GET", body?:unknown, suffix="",origin?:string)=>new Request(url+suffix,{
 method,headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{"content-type":"application/json"}),...(origin?{origin}:{})},
 ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
const data=async (response:Response)=>{const result=await response.json();assert.equal(result.ok,true);return result.data;};

test("disabled smart notification start and settings mutations cannot allocate a session or consume quotas",async()=>{
 const db=new SqliteWorkspace();configureWorkspaceDb(db);
 const previousFlag=process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
 process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED="0";
 try{
  const api=createNotificationController();
  const start=await api.POST(request(null,"POST",{action:"start",consent:true}));
  assert.equal(start.status,503);assert.equal(start.headers.get("set-cookie"),null);
  assert.equal((await start.json()).error.code,"SMART_NOTIFICATIONS_UNAVAILABLE");
  const anonymous=await api.GET(request(null));
  assert.equal((await data(anonymous)).smartAvailable,false);
  assert.equal(anonymous.headers.get("set-cookie"),null);
  const disablePatch=await api.PATCH(request(null,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:true}));
  assert.equal(disablePatch.status,503);assert.equal(disablePatch.headers.get("set-cookie"),null);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_quota"))?.n,0);
  // Even an authenticated legacy session's attempt must not spend its quota.
  const session=await sessionFor(request(null),db,T0),cookie=session.setCookie!.split(";")[0];
  const before=(await one<{n:number}>(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota"))?.n;
  assert.equal((await api.POST(request(cookie,"POST",{action:"start",consent:true}))).status,503);
  assert.equal((await api.PATCH(request(cookie,"PATCH",{action:"artist",name:"Hòa",enabled:true,consent:true}))).status,503);
  assert.equal((await one<{n:number}>(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota"))?.n,before);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,1);
 }finally{
  if(previousFlag===undefined)delete process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;else process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED=previousFlag;
  db.close();
 }
});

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
  const integrated=createNotificationController(createDurableSmartNotificationStore);
  const unified=await data(await integrated.GET(request(cookieA)));
  assert.equal(unified.mode,"smart");assert.equal(unified.unreadCount,1);
  const remaining=unified.notifications.find((n:{readAt:string|null})=>n.readAt===null);
  assert.equal((await integrated.PATCH(request(cookieB,"PATCH",{action:"read",id:remaining.id}))).status,404);
  assert.equal((await integrated.PATCH(request(cookieA,"PATCH",{action:"read",id:remaining.id}))).status,200);
  assert.equal((await data(await integrated.GET(request(cookieA)))).unreadCount,0);
  await deleteWorkspace(db,a.ownerId);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_notifications"))?.n,0);
 }finally{db.close();}
});

test("smart controller uses durable SQLite settings, owner isolation, consent and erasure",async()=>{
 const db=new SqliteWorkspace();configureWorkspaceDb(db);
 const previous=process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
 process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED="1";
 try {
  const api=createNotificationController(createDurableSmartNotificationStore);
  assert.equal((await api.POST(request(null,"POST",{action:"start",consent:false}))).status,400);
  assert.equal((await api.PATCH(request(null,"PATCH",{action:"preference",kind:"PRICE_CHANGED",enabled:true,consent:true}))).status,401);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,0);
  const beforePassive=(await one<{n:number}>(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota"))?.n;
  const passive=await api.GET(request(null));
  assert.equal((await data(passive)).smartAvailable,true);
  assert.equal(passive.headers.get("set-cookie"),null);
  assert.equal((await one<{n:number}>(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota"))?.n,beforePassive);
  const start=await api.POST(request(null,"POST",{action:"start",consent:true}));
  assert.ok(start.headers.get("set-cookie"));
  const started=await data(start);assert.equal(started.mode,"smart");
  assert.equal(Object.values(started.preferences).every(p=>(p as {enabled:boolean}).enabled===false),true);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,1);
  const ca=start.headers.get("set-cookie")!.split(";")[0];
  const a=await sessionFor(request(ca),db),b=await sessionFor(request(null),db);
  const cb=b.setCookie!.split(";")[0];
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
  assert.equal((await createDurableSmartNotificationStore(db).list(b.ownerId)).preferences.PRICE_CHANGED.enabled,false);
  // A new controller/store instance reads persisted state, not a process map.
  assert.equal((await createNotificationController(createDurableSmartNotificationStore).GET(request(ca))).status,200);
  assert.equal((await createDurableSmartNotificationStore(db).list(a.ownerId)).artistFollows[0].name,"Hòa");
  const unfollow=await data(await api.PATCH(request(ca,"PATCH",{action:"artist",name:"HÒA",enabled:false,consent:true})));
  assert.equal(unfollow.artistFollows[0].enabled,false);
  await data(await api.PATCH(request(ca,"PATCH",{action:"artist",name:"Hòa",enabled:true,consent:true})));
  await deleteWorkspace(db,a.ownerId);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_artist_subscriptions"))?.n,0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_smart_notification_preferences"))?.n,0);
  assert.equal((await createDurableSmartNotificationStore(db).list(b.ownerId)).artistFollows.length,0);
  const stale=await api.GET(request(ca));
  const staleInbox=await data(stale);assert.equal(staleInbox.mode,"no_session");assert.equal(staleInbox.smartAvailable,true);
  assert.ok(stale.headers.get("set-cookie")?.includes("Max-Age=0"));
  assert.equal((await api.PATCH(request(ca,"PATCH",{action:"artist",name:"Hòa",enabled:true,consent:true}))).status,401);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_sessions"))?.n,1);
 }finally{
  if(previous===undefined)delete process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;else process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED=previous;
  db.close();
 }
});

test("notification input validation and response guards distinguish unavailable from empty, reject inconsistent counts",()=>{
 assert.throws(()=>notificationMutation({action:"read",id:"x",ownerId:"someone"}));
 assert.throws(()=>notificationMutation({action:"artist",name:" ",enabled:true,consent:true}));
 assert.deepEqual(notificationMutation({action:"artist",name:" Hòa ",enabled:true,consent:true}),{action:"artist",name:"Hòa",enabled:true,consent:true});
 const missing={mode:"no_session",notifications:[],unreadCount:null,unreadCountExact:false,preferences:null,artistFollows:null};
 assert.equal(isNotificationInbox(missing),false);
 assert.ok(isNotificationInbox({...missing,smartAvailable:false}));assert.ok(isNotificationInbox({...missing,smartAvailable:true}));
 assert.equal(isNotificationInbox({...missing,smartAvailable:false,unreadCount:0}),false);
 assert.equal(isNotificationInbox({mode:"smart",notifications:[],unreadCount:0,unreadCountExact:true,preferences:null,artistFollows:null}),false);
});
