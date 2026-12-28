import { test } from "node:test";
import assert from "node:assert/strict";
import type { Event, Evidence, TicketOffer } from "../../src/contracts/eventlink.ts";
import { defaultDiscoveryFilters, eventSourceState, filterDiscovery, selectedDiscoveryOffer, latestSource } from "../../src/lib/discovery.ts";
const now = Date.parse("2026-12-28T12:00:00Z"), stamp = (delta: number) => new Date(now + delta).toISOString();
const url = "https://test.example.org/synthetic";
const evidence: Evidence = { id: "identity", url, title: "SYNTHETIC", claim: "event_identity", excerpt: "name=SYNTHETIC; startDate=2027-01-02T00:00:00Z", sourceType: "official_organizer", retrievedAt: stamp(-1000), limitations: null };
const price: Evidence = { ...evidence, id: "price", claim: "ticket_offer" };
const status: Evidence = { ...evidence, id: "status", claim: "ticket_status" };
const offer: TicketOffer = { id:"offer", category:"TEST", seatingType:"unknown", priceMin: 100000, priceMax: 200000, currency:"VND", status:"AVAILABLE_VERIFIED", checkedAt: stamp(-1000), evidenceIds:["price","status"], bookingUrl:url };
const event: Event = { id:"synthetic-one", title:"SYNTHETIC", category:"concert", officialUrl:url, organizer:null, startsAt:"2027-01-02T00:00:00Z", endsAt:null, timezone:null, venue:null, city:null, country:null, offers:[offer], evidence:[evidence,price,status], accessibility:{status:"unknown",details:null,evidenceIds:[]} };

test("source identity requires matching authority, URL and observed title; stale is separate from unverified", () => {
  assert.equal(eventSourceState(event,now),"verified");
  assert.equal(eventSourceState(event,now,true),"older");
  assert.equal(eventSourceState(event,now+7*3600000),"older");
  assert.equal(eventSourceState({...event,evidence:[{...evidence,sourceType:"secondary"}]},now),"unverified");
  assert.equal(eventSourceState({...event,evidence:[{...evidence,claim:"discovery_listing"}]},now),"unverified");
  assert.equal(eventSourceState({...event,evidence:[{...evidence,excerpt:"name=Other; startDate=unknown"}]},now),"unverified");
  assert.equal(eventSourceState({...event,evidence:[{...evidence,retrievedAt:stamp(10)}]},now),"unverified");
  assert.equal(latestSource({...event,evidence:[{...evidence,retrievedAt:stamp(10)},price]},now)?.id,"price");
});
test("budget and ticket status must match one current evidenced offer; unknown, stale and foreign prices excluded", () => {
  const filters = {...defaultDiscoveryFilters, budget:"200000", ticket:"AVAILABLE_VERIFIED" as const};
  assert.equal(selectedDiscoveryOffer(event,filters,now)?.id,"offer");
  assert.equal(selectedDiscoveryOffer(event,{...filters,budget:"150000"},now),undefined);
  assert.equal(selectedDiscoveryOffer(event,filters,now+121000),undefined);
  assert.equal(selectedDiscoveryOffer(event,filters,now,true),undefined);
  assert.equal(selectedDiscoveryOffer({...event,offers:[{...offer,currency:"USD"}]},filters,now),undefined);
  assert.equal(selectedDiscoveryOffer({...event,offers:[{...offer,priceMax:null}]},filters,now),undefined);
  assert.equal(selectedDiscoveryOffer({...event,offers:[{...offer,priceMin:0,priceMax:0,evidenceIds:[]}]},{...filters,budget:"0"},now),undefined);
  const unknown = {...event,id:"unknown",offers:[]};
  assert.deepEqual(filterDiscovery([unknown],e=>e,{...defaultDiscoveryFilters,ticket:"UNKNOWN"},now),[unknown]);
});
test("page sorting keeps unknowns last and removes duplicate IDs without inventing rows", () => {
  const unknown = {...event,id:"unknown",startsAt:null,evidence:[],offers:[]};
  const late = {...event,id:"late",startsAt:"2027-01-03T00:00:00Z"};
  assert.deepEqual(filterDiscovery([unknown,late,event,event],e=>e,{...defaultDiscoveryFilters,sort:"soon"},now).map(e=>e.id),["synthetic-one","late","unknown"]);
  assert.deepEqual(filterDiscovery([unknown,event],e=>e,{...defaultDiscoveryFilters,sort:"price"},now).map(e=>e.id),["synthetic-one","unknown"]);
});
