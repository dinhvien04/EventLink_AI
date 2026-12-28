import { test } from "node:test";
import assert from "node:assert/strict";
import { configuredTrust, extractEvents } from "../../src/server/events/extraction.ts";
import { detectConcertNotices, recipientEligible, processConcertNotices } from "../../src/server/notifications/detector.ts";
import { defaultNotificationPreferences } from "../../src/contracts/notifications.ts";
import type { ConcertNoticeSnapshot, NoticeOfferHistory, SmartNotificationStore, NotificationCandidate, RecipientEligibility } from "../../src/server/notifications/port.ts";
import { fixtureEvent, fixturePage, FIXTURE_TIME } from "./fixtures.ts";

// Real Round 3 extractor, synthetic reviewed host & fixed clock. No source calls.
const origin = "https://notice.fixture.example.org", url = origin + "/events/synthetic";
process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS = "notice.fixture.example.org";
const t0 = FIXTURE_TIME, t1 = "2026-12-28T04:00:00.000Z", t2 = "2026-12-28T05:00:00.000Z";
const release = "2026-12-28T03:00:00.000Z";
const performer = [{ "@type":"Person", name:"Hòa" }];
function snapshot(at:string, options:Record<string,unknown> = {}, offerOverrides:Record<string,unknown> = {}, firstSeenAt=t0):ConcertNoticeSnapshot {
  const raw = fixtureEvent({ "@type":"MusicEvent", name:"SYNTHETIC Concert", performer,
    offers:{ "@type":"Offer",name:"General", sku:"one",price:100000,priceCurrency:"VND",
      availability:"InStock",...offerOverrides },...options });
  const [ex]=extractEvents(fixturePage(raw,url,at),configuredTrust(),Date.parse(at),true);
  assert.ok(ex);
  return {sourceId:"approved-fixture",occurrenceKey:"provider:occurrence-one",sourceUrl:url,direct:true,complete:true,observedAt:at,
    firstSeenAt,event:ex.event,artistNames:ex.concertDetails!.artistNames,onSaleAt:ex.concertDetails!.onSaleAt};
}
function history(s:ConcertNoticeSnapshot):NoticeOfferHistory {
 const o=s.event.offers[0];
 return {sourceId:s.sourceId,occurrenceKey:s.occurrenceKey,sourceUrl:s.sourceUrl,direct:s.direct,complete:s.complete,eventId:s.event.id,offerId:o.id,category:o.category,
  observedAt:s.observedAt,priceMin:o.priceMin,priceMax:o.priceMax,currency:o.currency,status:o.status,evidence:s.event.evidence.filter(e=>o.evidenceIds.includes(e.id))};
}
const notices = (current:ConcertNoticeSnapshot,previous:ConcertNoticeSnapshot|null=null, prior:NoticeOfferHistory[]=[]) =>
  detectConcertNotices({current,previous,history:prior,now:current.observedAt});
const kinds = (c:NotificationCandidate[])=>c.map(n=>n.kind);

test("artist new catalog concert and precise upcoming sale emit source-bound deterministic candidates",()=>{
 const current=snapshot(t0,{}, {availability:undefined,availabilityStarts:release});
 const first=notices(current);
 assert.deepEqual(kinds(first),["ARTIST_CONCERT_NEW","SALE_UPCOMING"]);
 assert.equal(first[0].artistName,"Hòa");
 assert.equal(first[1].newValue,release);
 assert.ok(first[1].evidence.some(e=>e.claim==="ticket_sale_start"&&e.excerpt==="Offer.availabilityStarts="+release));
 assert.deepEqual(notices(current).map(x=>x.key),first.map(x=>x.key));
 assert.deepEqual(notices({...current,firstSeenAt:"2026-12-27T02:00:00.000Z"}).map(n=>n.kind),["SALE_UPCOMING"]);
 const noArtist={...current,artistNames:["Hoa"]};
 assert.deepEqual(kinds(notices(noArtist)),["SALE_UPCOMING"]);
 const noRelease={...current,onSaleAt:"2026-12-28T10:00:00.000Z"};
 assert.deepEqual(kinds(notices(noRelease)),["ARTIST_CONCERT_NEW"]);
});

test("sale open needs exact verified preceding upcoming status and explicit current stock; history price change uses same offer and currency",()=>{
 const old=snapshot(t0,{}, {availability:undefined,availabilityStarts:release,price:100000});
 const current=snapshot(t1,{}, {availabilityStarts:release,price:150000});
 const result=notices(current,old,[history(old)]);
 assert.deepEqual(kinds(result),["SALE_OPEN","PRICE_CHANGED"]);
 assert.ok(result[0].offerId===current.event.offers[0].id);
 assert.deepEqual(result.slice(1).map(n=>[n.oldValue,n.newValue]),[["100000–100000 VND","150000–150000 VND"]]);
 assert.ok(result[1].evidence.some(e=>e.retrievedAt===t0));
 const currency=snapshot(t1,{}, {price:120,priceCurrency:"USD",availabilityStarts:release});
 assert.ok(!kinds(notices(currency,old,[history(old)])).includes("PRICE_CHANGED"));
 const unknown=snapshot(t1,{}, {availability:undefined,availabilityStarts:release});
 assert.ok(!kinds(notices(unknown,old,[history(old)])).includes("SALE_OPEN"));
 assert.deepEqual(notices(current,old,[{...history(old),sourceId:"other-source"}]),[]);
});

test("sold out and reopening are distinct direct exact-category transitions, not inferred from UNKNOWN",()=>{
 const available=snapshot(t0);
 const sold=snapshot(t1,{}, {availability:"SoldOut"});
 const reopened=snapshot(t2);
 assert.deepEqual(kinds(notices(sold,available,[history(available)])),["TICKET_SOLD_OUT"]);
 assert.deepEqual(kinds(notices(reopened,sold,[history(sold)])),["TICKET_REOPENED"]);
 assert.deepEqual(notices(reopened,sold,[{...history(sold),status:"UNKNOWN"}]),[]);
 assert.deepEqual(notices(reopened,sold,[{...history(sold),direct:false}]),[]);
 // A later unknown/partial observation cannot be skipped to resurrect an old baseline.
 const partial={...history(sold),observedAt:"2026-12-28T04:30:00.000Z",complete:false};
 assert.deepEqual(notices(reopened,sold,[history(sold),partial]),[]);
 const wrong={...reopened,event:{...reopened.event,offers:reopened.event.offers.map(o=>({...o,status:"SOLD_OUT" as const}))}};
 assert.deepEqual(notices(wrong,sold,[history(sold)]),[]);
});

test("reschedule, postponement and cancellation require explicit source lifecycle and stable occurrence continuity",()=>{
 const old=snapshot(t0,{"eventStatus":"EventScheduled"});
 const moved=snapshot(t1,{"eventStatus":"EventRescheduled","startDate":"2027-01-11T10:00:00+07:00","endDate":"2027-01-11T12:00:00+07:00"},{availability:undefined});
 assert.notEqual(moved.event.id,old.event.id,"canonical IDs change with date");
 assert.deepEqual(kinds(notices(moved,old)),["CONCERT_RESCHEDULED"]);
 assert.deepEqual(notices({...moved,occurrenceKey:"other"},old),[]);
 const postponed=snapshot(t1,{"eventStatus":"EventPostponed"},{availability:undefined});
 assert.deepEqual(kinds(notices(postponed,old)),["CONCERT_POSTPONED"]);
 const cancelled=snapshot(t1,{"eventStatus":"https://schema.org/EventCancelled"},{availability:undefined});
 assert.deepEqual(kinds(notices(cancelled,old)),["CONCERT_CANCELLED"]);
 const again=snapshot(t2,{"eventStatus":"EventCancelled"},{availability:undefined});
 assert.deepEqual(notices(again,cancelled),[]);
 assert.deepEqual(notices(cancelled,null),[]);
 const movedWithoutProof=snapshot(t1,{"startDate":"2027-01-11T10:00:00+07:00","endDate":"2027-01-11T12:00:00+07:00"},{availability:undefined});
 assert.deepEqual(notices(movedWithoutProof,old),[]);
});

test("detector fails closed on stale, partial, unreviewed, conflicting or malformed evidence",()=>{
 const old=snapshot(t0);
 const current=snapshot(t1,{}, {price:150000,availability:"SoldOut"});
 for(const bad of [
   {...current,direct:false},{...current,complete:false},{...current,sourceUrl:origin+"/events/wrong"},
   {...current,event:{...current.event,evidence:current.event.evidence.map(e=>({...e,sourceType:"secondary" as const}))}},
   {...current,event:{...current.event,evidence:current.event.evidence.map(e=>({...e,retrievedAt:t0}))}},
 ]) assert.deepEqual(notices(bad,old,[history(old)]),[]);
 assert.deepEqual(detectConcertNotices({current,previous:old,history:[history(old)],now:t2}),[]);
 const wrongPrice={...current,event:{...current.event,evidence:current.event.evidence.map(e=>e.claim==="ticket_offer"?{...e,excerpt:"category=General; priceMin=2 VND; priceMax=2 VND"}:e)}};
 assert.deepEqual(kinds(notices(wrongPrice,old,[history(old)])),["TICKET_SOLD_OUT"]);
 const conflict={...current,event:{...current.event,evidence:[...current.event.evidence,{...current.event.evidence.find(e=>e.claim==="ticket_status")!,id:"other-state",excerpt:"category=General; eventStatus=EventCancelled"}]}};
 assert.deepEqual(notices(conflict,old,[history(old)]),[]);
 const statusProof=current.event.evidence.find(e=>e.claim==="ticket_status")!;
 const inconsistent={...statusProof,id:"alternate-boundary",excerpt:statusProof.excerpt+"; availabilityEnds=2027-01-01T00:00:00.000Z"};
 const contradictory={...current,event:{...current.event,evidence:[...current.event.evidence,inconsistent],
  offers:current.event.offers.map(o=>({...o,evidenceIds:[...o.evidenceIds,inconsistent.id]}))}};
 assert.deepEqual(kinds(notices(contradictory,old,[history(old)])),["PRICE_CHANGED"]);
});

test("eligibility requires explicit per-kind opt-in, active owner, exact artist/watch and non-retroactive consent",()=>{
 const c=snapshot(t0,{}, {availability:undefined,availabilityStarts:release});
 const [artist,upcoming]=notices(c);
 const owner:RecipientEligibility={expiresAt:t2,preferences:defaultNotificationPreferences(),artistFollows:[{name:"Hòa",enabled:true,updatedAt:t0}],
  watches:[{eventId:c.event.id,offerId:c.event.offers[0].id,enabled:true,notifyStatus:true,notifyRelease:true,createdAt:t0,updatedAt:t0}]};
 assert.equal(recipientEligible(artist,owner,t1),false);
 owner.preferences.ARTIST_CONCERT_NEW={enabled:true,updatedAt:t0};
 owner.preferences.SALE_UPCOMING={enabled:true,updatedAt:t0};
 assert.equal(recipientEligible(artist,owner,t1),true);
 assert.equal(recipientEligible(upcoming,owner,t1),true);
 assert.equal(recipientEligible(artist,{...owner,artistFollows:[{name:"Hoa",enabled:true,updatedAt:t0}]},t1),false);
 assert.equal(recipientEligible(upcoming,{...owner,watches:owner.watches.map(w=>({...w,enabled:false}))},t1),false);
 assert.equal(recipientEligible(upcoming,{...owner,watches:owner.watches.map(w=>({...w,notifyRelease:false}))},t1),false);
 assert.equal(recipientEligible(upcoming,{...owner,expiresAt:t1},t1),false);
 owner.preferences.SALE_UPCOMING={enabled:true,updatedAt:t1};
 assert.equal(recipientEligible(upcoming,owner,t1),false);
});

test("service submits candidates through C's port, retry keys stable and no send on invalid input (test double only)",async()=>{
 const current=snapshot(t0,{}, {availability:undefined,availabilityStarts:release});
 const seen=new Set<string>();let calls=0;
 const store:Pick<SmartNotificationStore,"enqueueEligible">={async enqueueEligible(c){calls++;if(seen.has(c.key))return 0;seen.add(c.key);return 1;}};
 const args={current,previous:null,history:[],now:t0};
 // Only the enqueue method is used by this service; C owns durable transaction/dedupe.
 assert.deepEqual(await processConcertNotices(args,store),{candidates:2,stored:2});
 assert.deepEqual(await processConcertNotices(args,store),{candidates:2,stored:0});
 assert.deepEqual(await processConcertNotices({...args,current:{...current,complete:false}},store),{candidates:0,stored:0});
 assert.equal(calls,4);
});
