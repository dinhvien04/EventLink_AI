import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fromNeon } from "../../src/server/db/neon.ts";
import { configureWorkspaceDb, one, sql, type WorkspaceDb, type Statement } from "../../src/server/db/client.ts";
import { deleteWorkspace, sessionFor } from "../../src/server/db/session.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { addWatch, listNotifications, markNotificationRead } from "../../src/server/watchlist/index.ts";
import { createNeonSmartNotificationStore } from "../../src/server/notifications/neon-store.ts";
import { neonSmartNotificationStoreFor } from "../../src/server/notifications/composition.ts";
import { createNotificationController } from "../../src/server/notifications/controller.ts";
import { SMART_NOTIFICATION_KINDS } from "../../src/contracts/notifications.ts";
import { detectConcertNotices, processConcertNotices } from "../../src/server/notifications/detector.ts";
import type { ConcertNoticeSnapshot, NoticeOfferHistory, NotificationCandidate } from "../../src/server/notifications/port.ts";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import { isNotificationInbox } from "../../src/lib/notifications.ts";
import { fixtureEvent, fixturePage } from "../events/fixtures.ts";

const testUrlFile=process.env.EVENTLINK_SMART_NEON_TEST_URL_FILE;
const now=()=>new Date().toISOString();
const after=(at:string,ms:number)=>new Date(Date.parse(at)+ms).toISOString();
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const key=(text:string)=>createHash("sha256").update(text).digest("hex");
const endpoint="https://eventlink.fixture.example.org/api/notifications";
const request=(cookie:string|null,method="GET",body?:unknown)=>new Request(endpoint,{
  method,headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{"content-type":"application/json"})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
const data=async(response:Response)=>{
  const result=await response.json();assert.equal(result.ok,true,JSON.stringify(result));return result.data;
};

test("composition fails closed without explicit flag and never binds SQLite",()=>{
  const db:WorkspaceDb={dialect:"postgres",async query(){throw Error("not called");},async batch(){throw Error("not called");}};
  const old=process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
  try {
    delete process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
    assert.equal(neonSmartNotificationStoreFor(db),null);
    process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED="1";
    assert.ok(neonSmartNotificationStoreFor(db));
    assert.equal(neonSmartNotificationStoreFor({...db,dialect:"sqlite"}),null);
    assert.throws(()=>createNeonSmartNotificationStore({...db,dialect:"sqlite"}),/require Neon/);
  } finally{
    if(old===undefined)delete process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
    else process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED=old;
  }
});

test("bounded fanout retries use the same owner/candidate uniqueness, no silent truncation",async()=>{
  const at="2026-12-28T03:00:00.000Z",calls:Statement[]=[];
  const candidate:NotificationCandidate={key:"a".repeat(64),kind:"ARTIST_CONCERT_NEW",eventId:"event_"+"a".repeat(24),
    previousEventId:null,offerId:null,artistName:"Hòa",title:"Synthetic",oldValue:null,newValue:"2027-01-01T00:00:00.000Z",
    observedAt:at,evidence:[{id:"proof",url:"https://notice.fixture.example.org/event",title:"Fixture",
      sourceType:"official_organizer",retrievedAt:at,claim:"event_identity",excerpt:null,limitations:null}]};
  const db:WorkspaceDb={dialect:"postgres",async query(){throw Error("fanout must use a serializable batch");},
    async batch(statements){calls.push(...statements);return [{rows:[{selected:calls.length<=10?50:0,inserted:calls.length<=10?50:0}],changes:1}];}};
  const store=createNeonSmartNotificationStore(db);
  await assert.rejects(store.enqueueEligible(candidate,at),/bounded retry/);
  assert.equal(calls.length,10);
  assert.ok(calls.every(s=>s.params?.[0]===candidate.key&&s.sql.includes("ON CONFLICT(smart_owner_id,smart_candidate_key) DO NOTHING")));
  assert.equal(await store.enqueueEligible(candidate,at),0);
  assert.equal(calls.length,11);
  await assert.rejects(store.enqueueEligible({...candidate,key:"invalid"},at),/Invalid notification/);
  assert.equal(calls.length,11);
});

// Exclusive opt-in URL file and branch-local guard. Never use DATABASE_URL.
test("real Neon smart store: 9 kinds, API, unified inbox, consent, fanout, race and erasure",{
  skip:!testUrlFile,timeout:240_000
},async()=>{
  const db=fromNeon(readFileSync(testUrlFile!,"utf8").trim());
  assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_smart_neon_test_guard LIMIT 1"))?.marker,
    "sprint4-notification-infra-test");
  const previousFlag=process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;
  const previousTrust=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
  process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED="1";
  process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="notice.fixture.example.org";
  configureWorkspaceDb(db);
  const store=createNeonSmartNotificationStore(db),api=createNotificationController();
  const run=crypto.randomUUID(),artist="Hòa "+run,sourceUrl="https://notice.fixture.example.org/events/"+run;
  const owners:string[]=[],events=new Set<string>();
  const session=async()=>{
    const s=await sessionFor(request(null),db,now());owners.push(s.ownerId);
    return {...s,cookie:s.setCookie!.split(";")[0]};
  };
  const snapshot=(at:string,firstSeenAt=at,extra:Record<string,unknown>={},offer:Record<string,unknown>={}):ConcertNoticeSnapshot=>{
    const event=fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC "+run,
      startDate:after(at,14*86400000),endDate:after(at,14*86400000+7200000),
      performer:[{"@type":"Person",name:artist}],
      offers:{"@type":"Offer",name:"General",sku:"one",price:100000,priceCurrency:"VND",availability:"InStock",...offer},
      ...extra});
    const [ex]=extractEvents(fixturePage(event,sourceUrl,at),configuredTrust(),Date.parse(at),true);
    assert.ok(ex);events.add(ex.event.id);
    return {sourceId:"approved-fixture",occurrenceKey:"provider:"+run,sourceUrl,direct:true,complete:true,observedAt:at,
      firstSeenAt,event:ex.event,artistNames:ex.concertDetails!.artistNames,onSaleAt:ex.concertDetails!.onSaleAt};
  };
  const hist=(s:ConcertNoticeSnapshot):NoticeOfferHistory=>{
    const o=s.event.offers[0];
    return {sourceId:s.sourceId,sourceUrl:s.sourceUrl,occurrenceKey:s.occurrenceKey,direct:s.direct,complete:s.complete,
      eventId:s.event.id,offerId:o.id,category:o.category,observedAt:s.observedAt,status:o.status,
      priceMin:o.priceMin,priceMax:o.priceMax,currency:o.currency,evidence:s.event.evidence.filter(e=>o.evidenceIds.includes(e.id))};
  };
  const commit=async(s:ConcertNoticeSnapshot)=>persistCatalogEvent(db,s.event,s.observedAt);
  const counts=async(owner:string)=>await one<{prefs:number;artists:number;smart:number;legacy:number}>(db,`SELECT
    (SELECT count(*) FROM workspace_smart_notification_preferences WHERE owner_id=?) AS prefs,
    (SELECT count(*) FROM workspace_artist_subscriptions WHERE owner_id=?) AS artists,
    (SELECT count(*) FROM workspace_notifications WHERE smart_owner_id=?) AS smart,
    (SELECT count(*) FROM workspace_notifications n JOIN workspace_watches w ON w.id=n.watch_id WHERE w.owner_id=?) AS legacy`,owner,owner,owner,owner);
  try{
    const a=await session(),b=await session(),late=await session();
    const initial=await data(await api.GET(request(a.cookie)));
    assert.ok(isNotificationInbox(initial));assert.equal(initial.mode,"smart");
    assert.equal(initial.unreadCountExact,true);assert.ok(SMART_NOTIFICATION_KINDS.every(k=>initial.preferences![k].enabled===false));
    assert.equal((await counts(a.ownerId))?.prefs,0);
    const tSeed=now(),startDate=after(tSeed,14*86400000),endDate=after(startDate,7200000);
    const fixed={startDate,endDate};
    const seed=snapshot(tSeed,tSeed,fixed);await commit(seed);
    const watch=await addWatch(db,a.ownerId,{eventId:seed.event.id,consent:true},now());
    // A second exact offer watch proves owner+candidate dedupe across matching watches.
    await addWatch(db,a.ownerId,{eventId:seed.event.id,offerId:seed.event.offers[0].id,consent:true},now());
    await addWatch(db,b.ownerId,{eventId:seed.event.id,consent:true,notifyStatus:true,notifyRelease:false},now());
    await addWatch(db,late.ownerId,{eventId:seed.event.id,consent:true},now());
    for(const kind of SMART_NOTIFICATION_KINDS)await store.setPreference(a.ownerId,{kind,enabled:true,consent:true},now());
    await data(await api.PATCH(request(b.cookie,"PATCH",{action:"preference",kind:"SALE_UPCOMING",enabled:true,consent:true})));
    await store.setPreference(b.ownerId,{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},now());
    await store.setArtistFollow(b.ownerId,{name:artist.replace("Hòa","Hoa"),enabled:true,consent:true},now());
    await data(await api.PATCH(request(a.cookie,"PATCH",{action:"artist",name:artist.normalize("NFD").toUpperCase(),enabled:true,consent:true})));
    await store.setArtistFollow(a.ownerId,{name:"  "+artist+"  ",enabled:true,consent:true},now());
    assert.equal((await store.list(a.ownerId)).artistFollows.length,1);
    await assert.rejects(store.setPreference(a.ownerId,{kind:"SALE_OPEN",enabled:true,consent:false as true},now()),/consent/i);
    assert.equal((await api.PATCH(request(a.cookie,"PATCH",{action:"preference",kind:"SALE_OPEN",enabled:true,consent:true,ownerId:b.ownerId}))).status,400);
    // Existing prototype artist rows without explicit smart timestamps are not consent.
    await db.query(sql(`INSERT INTO workspace_artist_subscriptions(id,owner_id,artist_key,artist_name,enabled)
      VALUES(?,?,?,?,1)`,run+"-old",late.ownerId,artist.toLocaleLowerCase("vi"),artist));
    await store.setPreference(late.ownerId,{kind:"ARTIST_CONCERT_NEW",enabled:true,consent:true},now());
    const firstAt=now(),release=after(firstAt,5000);
    const first=snapshot(firstAt,firstAt,fixed,{availability:undefined,availabilityStarts:release});await commit(first);
    const initialArgs={current:first,previous:null,history:[],now:firstAt};
    const candidates=detectConcertNotices(initialArgs);
    assert.deepEqual(candidates.map(c=>c.kind),["ARTIST_CONCERT_NEW","SALE_UPCOMING"]);
    // Concurrent identical work and multiple matching watches produce exactly 2 rows.
    const runResults=await Promise.all([processConcertNotices(initialArgs,store),processConcertNotices(initialArgs,store)]);
    assert.equal(runResults.reduce((sum,r)=>sum+r.stored,0),2);
    assert.equal((await store.list(a.ownerId)).unreadCount,2);
    assert.equal((await store.list(b.ownerId)).unreadCount,0);assert.equal((await store.list(late.ownerId)).unreadCount,0);
    assert.equal((await processConcertNotices(initialArgs,store)).stored,0);
    assert.equal((await processConcertNotices({...initialArgs,current:{...first,complete:false}},store)).stored,0);
    // Late opt-in cannot backfill the old sale announcement.
    await store.setPreference(late.ownerId,{kind:"SALE_UPCOMING",enabled:true,consent:true},now());
    assert.equal(await store.enqueueEligible(candidates[1],now()),0);
    const emitted: NotificationCandidate[]=[...candidates];
    async function deliver(current:ConcertNoticeSnapshot,previous:ConcertNoticeSnapshot,history:NoticeOfferHistory[],expected:string[]){
      await commit(current);
      const args={current,previous,history,now:current.observedAt};
      const cs=detectConcertNotices(args);assert.deepEqual(cs.map(c=>c.kind),expected);
      emitted.push(...cs);
      const result=await processConcertNotices(args,store);assert.equal(result.stored,expected.length);
    }
    await delay(Math.max(0,Date.parse(release)-Date.now()+20));
    const open=snapshot(now(),firstAt,fixed,{availabilityStarts:release,price:150000});
    await deliver(open,first,[hist(first)],["SALE_OPEN","PRICE_CHANGED"]);
    const sold=snapshot(now(),firstAt,fixed,{availability:"SoldOut",price:150000});
    await deliver(sold,open,[hist(open)],["TICKET_SOLD_OUT"]);
    const reopened=snapshot(now(),firstAt,fixed,{price:150000});
    await deliver(reopened,sold,[hist(sold)],["TICKET_REOPENED"]);
    const postponed=snapshot(now(),firstAt,{...fixed,eventStatus:"EventPostponed"},{availability:undefined,price:150000});
    await deliver(postponed,reopened,[],["CONCERT_POSTPONED"]);
    const cancelled=snapshot(now(),firstAt,{...fixed,eventStatus:"EventCancelled"},{availability:undefined,price:150000});
    await deliver(cancelled,postponed,[],["CONCERT_CANCELLED"]);
    const moved=snapshot(now(),firstAt,{startDate:after(startDate,86400000),endDate:after(endDate,86400000),eventStatus:"EventRescheduled"},
      {availability:undefined,price:150000});
    await deliver(moved,cancelled,[],["CONCERT_RESCHEDULED"]);
    assert.deepEqual(new Set((await store.list(a.ownerId)).notifications.map(n=>n.kind)),new Set(SMART_NOTIFICATION_KINDS));
    assert.equal((await counts(a.ownerId))?.smart,9);
    // The existing legacy trigger continues to populate the SAME table and
    // existing API read receipts are consistent with the new inbox.
    const target=await one<{target_id:string}>(db,"SELECT target_id FROM workspace_watches WHERE id=?",watch.id);
    assert.ok(target);
    await db.query(sql(`INSERT INTO workspace_watch_changes(id,target_id,kind,old_value,new_value,observed_at,evidence_json)
      VALUES(?,?,'STATUS_CHANGED','UNKNOWN','SOLD_OUT',?,?)`,run+"-legacy",target.target_id,now(),JSON.stringify(first.event.evidence)));
    const legacy=(await listNotifications(db,a.ownerId))[0];assert.ok(legacy);
    const mixed=await data(await api.GET(request(a.cookie)));assert.ok(isNotificationInbox(mixed));
    assert.equal(mixed.notifications.length,10);assert.equal(mixed.unreadCount,10);
    const smart=mixed.notifications.find(n=>n.kind==="ARTIST_CONCERT_NEW")!;
    assert.equal((await api.PATCH(request(b.cookie,"PATCH",{action:"read",id:smart.id}))).status,404);
    assert.equal((await api.PATCH(request(b.cookie,"PATCH",{action:"read",id:legacy.id}))).status,404);
    const receipt=await data(await api.PATCH(request(a.cookie,"PATCH",{action:"read",id:smart.id})));
    assert.equal(receipt.notification.id,smart.id);
    assert.equal((await store.markRead(a.ownerId,smart.id,now())).readAt,receipt.notification.readAt);
    await markNotificationRead(db,a.ownerId,legacy.id,now());
    assert.equal((await store.list(a.ownerId)).unreadCount,8);
    // Revoke, reject stale request and keep historical inbox readable. Re-enable
    // only for new observations, never retroactively for a different old key.
    const revokedAt=now();
    await store.setPreference(a.ownerId,{kind:"PRICE_CHANGED",enabled:false,consent:true},revokedAt);
    await assert.rejects(store.setPreference(a.ownerId,{kind:"PRICE_CHANGED",enabled:true,consent:true},after(revokedAt,-1000)),/concurrently/);
    const price=emitted.find(c=>c.kind==="PRICE_CHANGED")!;
    assert.equal(await store.enqueueEligible({...price,key:key(run+"-revoked")},now()),0);
    await store.setPreference(a.ownerId,{kind:"PRICE_CHANGED",enabled:true,consent:true},now());
    assert.equal(await store.enqueueEligible({...price,key:key(run+"-late")},now()),0);
    assert.equal((await store.list(a.ownerId)).notifications.length,10);
    await store.setArtistFollow(a.ownerId,{name:artist,enabled:false,consent:true},now());
    assert.equal(await store.enqueueEligible({...candidates[0],key:key(run+"-artist-revoked")},now()),0);
    await store.setArtistFollow(a.ownerId,{name:artist,enabled:true,consent:true},now());
    assert.equal(await store.enqueueEligible({...candidates[0],key:key(run+"-artist-late")},now()),0);
    // The canonical inbox enforces disjoint row shape and the smart watch FK
    // prohibits attaching another owner's watch even through SQL.
    await assert.rejects(db.query(sql("INSERT INTO workspace_notifications(id,created_at) VALUES(?,?)",run+"-invalid",now())));
    await assert.rejects(db.query(sql(`INSERT INTO workspace_notifications(id,created_at,smart_owner_id,smart_candidate_key,smart_watch_id,
      smart_kind,smart_event_id,smart_title,smart_new_value,smart_observed_at,smart_evidence_json)
      VALUES(?,?,?,?,?,'PRICE_CHANGED',?,?,?,?,?)`,run+"-cross",now(),b.ownerId,key(run+"-cross"),watch.id,first.event.id,
      first.event.title,"fixture",firstAt,JSON.stringify(candidates[0].evidence))));
    // Make current session expired while retaining fixtures: API store never
    // reads/writes expired owners even before cleanup executes.
    await db.query(sql("UPDATE workspace_sessions SET expires_at=clock_timestamp() WHERE id=?",late.ownerId));
    await assert.rejects(store.list(late.ownerId),/not found/);
    await assert.rejects(store.setArtistFollow(late.ownerId,{name:artist,enabled:true,consent:true},now()),/not found/);
    // 53 eligible fixture owners cross the 50-row transaction boundary.
    const bulkOwners=Array.from({length:53},(_,i)=>run+"-bulk-"+String(i).padStart(2,"0"));
    owners.push(...bulkOwners);
    const oldAt=after(firstAt,-60_000),expires=after(now(),86400000),artistLower=artist.toLocaleLowerCase("vi");
    const bulkParams=JSON.stringify(bulkOwners);
    await db.batch([
      sql("INSERT INTO workspace_sessions(id,created_at,expires_at) SELECT value,?::timestamptz,?::timestamptz FROM jsonb_array_elements_text(?::jsonb)",oldAt,expires,bulkParams),
      sql(`INSERT INTO workspace_smart_notification_preferences(owner_id,kind,enabled,requested_at,updated_at)
        SELECT value,'ARTIST_CONCERT_NEW',1,?::timestamptz,?::timestamptz FROM jsonb_array_elements_text(?::jsonb)`,oldAt,oldAt,bulkParams),
      sql(`INSERT INTO workspace_artist_subscriptions(id,owner_id,artist_key,artist_name,enabled,created_at,updated_at,smart_requested_at,smart_updated_at)
        SELECT gen_random_uuid()::text,value,?,?,1,?::timestamptz,?::timestamptz,?::timestamptz,?::timestamptz FROM jsonb_array_elements_text(?::jsonb)`,
        artistLower,artist,oldAt,oldAt,oldAt,oldAt,bulkParams)
    ]);
    const multi=await Promise.all([store.enqueueEligible(candidates[0],now()),store.enqueueEligible(candidates[0],now())]);
    assert.equal(multi.reduce((s,n)=>s+n,0),53);
    assert.equal(await store.enqueueEligible(candidates[0],now()),0);
    assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_notifications WHERE smart_owner_id IN (SELECT value FROM jsonb_array_elements_text(?::jsonb))",bulkParams))?.n,53);
    // Exact count beyond returned 50; these are synthetic fixture rows, not
    // detector output. Owner/key unique constraint remains in force.
    await db.query(sql(`INSERT INTO workspace_notifications(id,created_at,smart_owner_id,smart_candidate_key,smart_kind,
        smart_event_id,smart_artist_name,smart_title,smart_new_value,smart_observed_at,smart_evidence_json)
      SELECT 'smart:'||gen_random_uuid()::text,clock_timestamp(),?,repeat(md5(?||i::text),2),'ARTIST_CONCERT_NEW',
        ?,?,?,?,?::timestamptz,? FROM generate_series(1,55) i`,a.ownerId,run,first.event.id,artist,first.event.title,first.event.startsAt,firstAt,JSON.stringify(candidates[0].evidence)));
    const capped=await store.list(a.ownerId);assert.equal(capped.notifications.length,50);assert.equal(capped.unreadCount,63);
    // Concurrent distinct follow writes cannot exceed the 30-entry cap.
    const cap=await session(),at=now();
    await db.query(sql(`INSERT INTO workspace_artist_subscriptions(id,owner_id,artist_key,artist_name,enabled,created_at,updated_at,smart_requested_at,smart_updated_at)
      SELECT gen_random_uuid()::text,?,'cap-'||i,'cap-'||i,1,?::timestamptz,?::timestamptz,?::timestamptz,?::timestamptz FROM generate_series(1,29) i`,cap.ownerId,at,at,at,at));
    const follows=await Promise.allSettled(["cap-a","cap-b"].map(name=>store.setArtistFollow(cap.ownerId,{name,enabled:true,consent:true},now())));
    assert.equal(follows.filter(r=>r.status==="fulfilled").length,1);
    assert.equal((await store.list(cap.ownerId)).artistFollows.length,30);
    // Race existing eligible owner erasure vs retry with same candidate key.
    const raceOwner=bulkOwners[0];
    const [,raced]=await Promise.all([deleteWorkspace(db,raceOwner),
      store.enqueueEligible({...candidates[0],key:key(run+"-erasure-race")},now())]);
    assert.ok(raced===52||raced===53,"enqueue can linearize before or after the concurrent deletion");
    assert.deepEqual(await counts(raceOwner),{prefs:0,artists:0,smart:0,legacy:0});
    await deleteWorkspace(db,a.ownerId);
    assert.deepEqual(await counts(a.ownerId),{prefs:0,artists:0,smart:0,legacy:0});
    assert.equal((await counts(b.ownerId))?.prefs,2);
    assert.equal((await one<{n:number}>(db,"SELECT count(*) n FROM workspace_notification_outbox o JOIN workspace_notifications n ON n.id=o.notification_id WHERE n.smart_owner_id IS NOT NULL"))?.n,0);
    await assert.rejects(store.markRead(a.ownerId,smart.id,now()),/not found/);
    console.log("Neon acceptance: 9 smart kinds, 1 legacy row, 53-recipient concurrent fanout, exact 63 unread, 30 artist limit, owner erasure.");
  }finally{
    // Delete only this run's fixture owners/catalog events; shared preexisting
    // test-branch data and all production data are outside this cleanup.
    const bulk=owners.filter(o=>o.startsWith(run+"-bulk-"));
    if(bulk.length)await db.query(sql("DELETE FROM workspace_sessions WHERE id IN (SELECT value FROM jsonb_array_elements_text(?::jsonb))",JSON.stringify(bulk)));
    for(const owner of owners.filter(o=>!bulk.includes(o)))await deleteWorkspace(db,owner);
    for(const event of events)await db.query(sql("DELETE FROM workspace_events WHERE id=?",event));
    if(previousFlag===undefined)delete process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED;else process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED=previousFlag;
    if(previousTrust===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=previousTrust;
  }
});
