import assert from "node:assert/strict";
import { test } from "node:test";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { configuredLimits,LimitGate } from "../../src/server/search/limits.ts";
import { fixtureEvent,fixturePage,official,FIXTURE_TIME } from "../events/fixtures.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { addSession } from "./fixtures.ts";
import { persistDiscoveryResult } from "../../src/server/db/catalog.ts";
import { planEventTrip } from "../../src/server/planner/index.ts";
import { adaptTicketVerifier,addWatch,listWatches,runWatchScheduler,listNotifications,explicitUpcomingRelease } from "../../src/server/watchlist/index.ts";
test("B's actual discovery/verification contract integrates with C's persistent planner and release scheduler (fixture page boundary only)",async()=>{
 const db=new SqliteWorkspace();
 let now=FIXTURE_TIME;
 const releaseAt="2026-12-28T04:00:00.000Z";
 const service=new EventService({
  now:()=>Date.parse(now),trust:configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org"}),
  gate:new LimitGate(configuredLimits({})),
  providers:[{name:"serper",async search(){return [{url:official,title:"Synthetic",snippet:"Synthetic fixture only.",provider:"serper",retrievedAt:now}];}}],
  reader:async(url,budget)=>{budget.useRead();return fixturePage(fixtureEvent({offers:{"@type":"Offer",name:"General registration",price:0,priceCurrency:"VND",availabilityStarts:releaseAt}}),url,now);}
 });
 try{
  const discovery=await service.searchEvents({locale:"vi",city:"Hà Nội",freeOnly:true});
  assert.equal(discovery.events.length,1);
  const event=discovery.events[0];
  assert.equal(event.offers[0].status,"UPCOMING_RELEASE");
  assert.deepEqual(await persistDiscoveryResult(db,discovery,now),[event.id]);
  const p=await planEventTrip({eventId:event.id,currency:"VND",budget:100000,travelMode:"public_transport",travelMinutes:45,costs:[{label:"Di chuyển",amount:20000,basis:"user_recorded"}]},db,now);
  assert.equal(p.total,20000);assert.ok(p.evidence.some(e=>e.claim==="ticket_offer"));
  await addSession(db,"owner",now);
  await addWatch(db,"owner",{eventId:event.id,consent:true},now);
  const verify=adaptTicketVerifier(request=>service.verifyTicketAvailability(request));
  const initial=await runWatchScheduler(db,verify,{now:()=>now});
  assert.equal(initial.checked,1);
  const w=(await listWatches(db,"owner",now))[0];
  assert.equal(w.status,"UPCOMING_RELEASE");assert.equal(w.releaseAt,releaseAt);assert.equal(w.nextCheckAt,releaseAt);
  now=releaseAt;
  const updated=await runWatchScheduler(db,verify,{now:()=>now});assert.equal(updated.checked,1);
  const changed=(await listWatches(db,"owner",now))[0];assert.equal(changed.status,"ON_SALE_UNVERIFIED");
  const alerts=await listNotifications(db,"owner");assert.ok(alerts.some(a=>a.kind==="RELEASE_DUE"));assert.ok(alerts.some(a=>a.kind==="STATUS_CHANGED"));
 }finally{db.close();}
});
test("release parser refuses ambiguous, untrusted or non-upcoming evidence",()=>{
 const evidence={id:"fixture",url:official,title:"Fixture",sourceType:"official_organizer" as const,retrievedAt:FIXTURE_TIME,claim:"ticket_status",
 excerpt:"category=General; availabilityStarts=2026-12-28T04:00:00.000Z",limitations:null};
 const b={status:"UPCOMING_RELEASE" as const,checkedAt:FIXTURE_TIME,warnings:[],evidence:[evidence]};
 assert.equal(explicitUpcomingRelease(b),"2026-12-28T04:00:00.000Z");
 assert.equal(explicitUpcomingRelease({...b,status:"ON_SALE_UNVERIFIED"}),null);
 assert.equal(explicitUpcomingRelease({...b,evidence:[{...evidence,sourceType:"secondary"}]}),null);
 assert.equal(explicitUpcomingRelease({...b,evidence:[{...evidence,excerpt:evidence.excerpt+"; availabilityStarts=2026-12-28T05:00:00.000Z"}]}),null);
});
