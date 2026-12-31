import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture,T0,tick } from "./fixtures.ts";
import { catalogEventStatements } from "../../src/server/db/catalog.ts";
import { queryCatalog } from "../../src/server/db/catalog-search.ts";
import { sql } from "../../src/server/db/client.ts";
import type { Event, SearchEventsRequest } from "../../src/contracts/eventlink.ts";

async function seed(db:SqliteWorkspace,id:string,title:string,city:string,options:Partial<Event>={},price=750000,standing=false){
  const e={...eventFixture({id,price}),category:"concert" as const,title,city,...options};
  e.evidence.push({...e.evidence[0],id:id+"-identity",claim:"event_identity"});
  if(standing){
    e.offers[0].seatingType="standing";
    e.evidence[0].excerpt="Khu đứng";
  }
  await db.batch(catalogEventStatements(e,T0));
}
test("Vietnamese intent and evidence-safe prices over the real catalog query",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  await seed(db,"show","Sơn Tùng","Hà Nội",{venue:"SVĐ Mỹ Đình",startsAt:tick(121),endsAt:tick(124)},499999,true);
  await seed(db,"cinema","Music","Hồ Chí Minh",{},500000,true);
  await seed(db,"week","Đêm đông","Hà Nội",{},100000);
  await seed(db,"south","Mỹ thuật","Kon Tum",{category:"exhibition"},0);
  await seed(db,"coast","Countdown","Hạ Long");
  const ids=async(keyword:string,filters:Partial<SearchEventsRequest>={},at=T0)=>
    (await queryCatalog(db,{keyword,locale:"vi",...filters},at)).events.map(e=>e.id);
  for (const [keyword,want] of Object.entries({
    "concert hn":["week","show"],"dem nhac ha noi":["week","show"],"my dinh":["show"],
    "su kien quang ngai":["south"],"countdown ha long":["coast"],"concert cuoi tuan nay":["show"],
    "ve dung duoi 500k":["show"],"trien lam mien phi":["south"],"concret hn":["week","show"],
    "sân vận động mỹ đình":["show"],"concert hcm":["cinema"],"concert 02/01/2027":["show"],
  })) assert.deepEqual(await ids(keyword),want,keyword);
  assert.deepEqual(await ids("concert hn",{city:"Đà Nẵng"}),[]);
  assert.deepEqual(await ids("concert cuoi tuan nay",{dateTo:"2026-12-31"}),[]);
  assert.deepEqual(await ids("ve dung duoi 500k",{maxBudget:300000}),[]);
  assert.deepEqual(await ids("ve dung duoi 500k",{},tick(7)),[]);
  assert.deepEqual(await ids("trien lam mien phi",{},tick(7)),[]);
  assert.deepEqual(await ids("concert 31/02/2027"),[]);
  assert.deepEqual(await ids("trien lam mien phi",{categories:["sports"]}),[]);
  await db.query(sql("UPDATE workspace_evidence SET excerpt=NULL WHERE claim='ticket_offer'"));
  assert.deepEqual(await ids("ve dung duoi 500k"),[]);
});

test("title relevance before venue with stable cross-page cursor",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  await seed(db,"a","Other","Hà Nội",{venue:"Countdown"});
  await seed(db,"b","Countdown live","Hà Nội");
  await seed(db,"c","Countdown","Hà Nội");
  const query={locale:"vi" as const,keyword:"countdown"};
  const first=await queryCatalog(db,query,T0,{limit:1});
  assert.deepEqual(first.persistedEventIds,["c"]);
  const rest=await queryCatalog(db,query,T0,{limit:2,cursor:first.nextCursor!});
  assert.deepEqual(rest.persistedEventIds,["b","a"]);
  assert.equal(rest.nextCursor,null);
});
