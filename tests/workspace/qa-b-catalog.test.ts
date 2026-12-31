import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createEventControllers } from "../../src/server/events/controller.ts";
import { EventService } from "../../src/server/events/service.ts";
import { configuredTrust } from "../../src/server/events/extraction.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { firstVisibleCatalogPage, queryCatalog } from "../../src/server/db/catalog-search.ts";
import { importReviewedCatalog, type ReviewedCatalogItem } from "../../src/server/db/catalog-import.ts";
import { one } from "../../src/server/db/client.ts";
import { eventFixture, T0 } from "./fixtures.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";

const request = (body: unknown) => new Request("https://fixture.invalid/api", {
  method: "POST", headers: {"content-type":"application/json"}, body: JSON.stringify(body),
});
const release = new URL("../../docs/data/research/nationwide-research-2026-12-29/release/",import.meta.url);
for (const [batch,id] of [["01","event_1f7fce6320b1b83afb141249"],["03","event_d94500479b6a12a60cf187d7"]]) {
  test("A01 reviewed schedule only, no ticket authority or network: "+id, async t => {
    const db = new SqliteWorkspace();
    t.after(()=>db.close());
    const now = "2026-12-29T16:00:00.000Z";
    const ref = "https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
    const {items} = JSON.parse(readFileSync(new URL("catalog-batch-"+batch+".json",release),"utf8")) as {items:ReviewedCatalogItem[]};
    const item = items.find(i=>i.event.id===id)!;
    const officialUrl = item.event.officialUrl!;
    await db.query({sql:"INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",params:[item.sourceId,officialUrl,now]});
    await importReviewedCatalog(db,{version:1,reviewRef:ref,items:[item]},ref,now);
    // Production runtime has SELECT on the source registry, not the operator ledger.
    await db.query({sql:"DROP TABLE workspace_catalog_imports"});
    let calls = 0;
    const service = new EventService({providers:[],trust:configuredTrust({}), reader:async()=>{calls++;throw Error("unexpected network");}});
    const verify = (body:unknown) => createEventControllers({db:()=>db,service,clock:()=>now}).verify(request(body));
    for (const body of [{eventId:id},{eventId:id,officialUrl}]) {
      const res = await verify(body);
      assert.equal(res.status,200);
      const {ok,data} = await res.json();
      assert.equal(ok,true);
      assert.equal(data.status,"UNKNOWN");
      assert.equal(data.checkedAt,null);
      assert.deepEqual(data.evidence,[]);
      assert.ok(data.warnings.includes("TICKET_VERIFICATION_UNAVAILABLE"));
    }
    assert.equal((await verify({eventId:id,officialUrl:"https://other.fixture.example.org/event"})).status,400);
    assert.equal((await verify({eventId:id,offerId:"invalid"})).status,400);
    assert.equal((await verify({eventId:id,offerId:"offer_"+"a".repeat(24)})).status,404);
    assert.equal((await verify({eventId:"invalid"})).status,400);
    assert.equal(calls,0);
    await db.query({sql:"UPDATE workspace_concert_sources SET enabled=1 WHERE id=?",params:[item.sourceId]});
    assert.equal((await verify({eventId:id})).status,400);
    await db.query({sql:"UPDATE workspace_concert_sources SET enabled=0 WHERE id=?",params:[item.sourceId]});
    assert.equal(await one(db,"SELECT used FROM workspace_quota WHERE bucket='retrieval:source-operations'"),null);
    const old = process.env.EVENTLINK_MANUAL_CATALOG_URLS;
    try {
      process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
      assert.equal((await verify({eventId:id})).status,400);
    } finally {
      if(old===undefined)delete process.env.EVENTLINK_MANUAL_CATALOG_URLS;
      else process.env.EVENTLINK_MANUAL_CATALOG_URLS=old;
    }
  });
}

// Synthetic SQLite rows only. A previously approved source may no longer be trusted.
const trust = configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"workspace.fixture.example.org"});
async function seed(db:SqliteWorkspace,n:number,approved:boolean,title="SYNTHETIC Ánh Dương") {
  const event=eventFixture({id:"event_"+String(n).padStart(24,"0")});
  event.title=title;event.category="concert";
  const url="https://"+(approved?"workspace":"revoked")+".fixture.example.org/fixture/"+n;
  event.officialUrl=url;event.evidence[0].url=url;
  event.evidence.push({...event.evidence[0],id:"identity-"+n,claim:"event_identity"});
  event.offers[0].bookingUrl=url;
  await persistCatalogEvent(db,event,T0);
  return event.id;
}
for(const revoked of [12,48]){
  test("B1 sparse catalog after "+revoked+" revoked rows",async t=>{
    const db = new SqliteWorkspace();t.after(()=>db.close());
    for(let n=1;n<=revoked;n++)await seed(db,n,false);
    const id=await seed(db,revoked+1,true);
    let calls=0;
    const service=new EventService({providers:[{name:"tavily",async search(){calls++;return [];}}],trust});
    const api=createEventControllers({db:()=>db,service,clock:()=>T0,catalogFirst:true});
    const args={keyword:"concerts",city:"Hanoi",locale:"en" as const};
    const res=await api.search(request(args));
    assert.equal(res.status,200);
    const {data}=await res.json();
    assert.equal(calls,0);
    assert.equal(data.searchSource,"catalog");
    if(revoked===12){
      assert.deepEqual(data.persistedEventIds,[id]);
      assert.equal(data.events[0].id,id);
      assert.equal(data.nextCursor,null);
      let time=0;
      const cutoff=await firstVisibleCatalogPage(db,args,T0,trust,()=>time+=1500);
      assert.ok(cutoff.nextCursor);
      assert.deepEqual(cutoff.warnings,["CATALOG_SCAN_INCOMPLETE"]);
    }else{
      assert.equal(data.events.length,0);
      assert.ok(data.nextCursor);
      assert.ok(data.warnings.includes("CATALOG_SCAN_INCOMPLETE"));
      assert.ok(!data.warnings.includes("CATALOG_EMPTY"));
      const rest=await queryCatalog(db,args,T0,{trust,cursor:data.nextCursor});
      assert.deepEqual(rest.persistedEventIds,[id]);
    }
  });
}

test("B3 VI/EN category intent, redundant city aliases and significant title words",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const first=await seed(db,1,true);
  const second=await seed(db,2,true,"SYNTHETIC Lost In Hanoi");
  await seed(db,3,true,"SYNTHETIC Lost");
  const find=async(keyword:string,city="Hà Nội")=>(await queryCatalog(db,{keyword,city,locale:"vi"},T0,{trust})).persistedEventIds;
  for (const q of ["đêm nhạc Ánh Dương","buoi hoa nhac anh duong tai Ha Noi","concerts anh duong in Hanoi"]) {
    assert.deepEqual(await find(q),[first],q);
  }
  for(const q of ["concerts in Hanoi","hòa nhạc ở Hà Nội","đêm nhạc tại TP Hà Nội","concerts Hanoi"]){
    assert.equal((await find(q,"Hanoi"))?.length,3,q);
  }
  assert.deepEqual(await find("concerts in Danang"),[]);
  assert.deepEqual(await find("Lost In Hanoi"),[second]);
  assert.deepEqual(await find("concert Lost In Hanoi"),[second]);
});

test("B6 reject invalid cursors at the HTTP boundary even with no runtime DB",async()=>{
  const old = process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
  process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED="1";
  try{
    const {GET}=await import("../../src/app/api/catalog/events/route.ts");
    for(const cursor of ["invalid","","%%%","e30",Buffer.from(JSON.stringify(["bad","id"])).toString("base64url")]){
      const res=await GET(new Request("https://fixture.invalid/api/catalog/events?cursor="+encodeURIComponent(cursor)));
      assert.equal(res.status,400,cursor);
      assert.equal((await res.json()).error.code,"BAD_REQUEST");
    }
  }finally{
    if(old===undefined)delete process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED;
    else process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED=old;
  }
});
