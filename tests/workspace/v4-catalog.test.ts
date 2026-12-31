import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {defaults, constraints} from "../../src/lib/preferences.ts";
import {selectPicks} from "../../src/lib/recommendations.ts";
import {queryCatalog} from "../../src/server/db/catalog-search.ts";
import {GET as catalog} from "../../src/app/api/catalog/events/route.ts";
import {GET as concerts} from "../../src/app/api/concerts/route.ts";
import {configureWorkspaceDb, sql} from "../../src/server/db/client.ts";
import {importReviewedCatalog, type ReviewedCatalogItem} from "../../src/server/db/catalog-import.ts";
import {PostgresOperationError} from "../../src/server/db/neon.ts";
import {createConcertControllers} from "../../src/server/db/concerts/catalog.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";

const now="2026-12-30T06:00:00.000Z";
const request=(path:string)=>new Request("https://fixture.invalid/api/"+path);
const read=(folder:string,file:string)=>JSON.parse(readFileSync(new URL(
  "../../docs/"+folder+"/release/"+file+".json",import.meta.url),"utf8"));

async function releaseFixture(db:SqliteWorkspace) {
  const sources=new Map<string,string>(), items:ReviewedCatalogItem[]=[];
  const ref="https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
  for(const [folder,numbers] of [
    ["data/research/nationwide-research-2026-12-29",["01","02","03"]],
    ["data/research/nationwide-research-round2",["04","05","06","07"]],
  ] as const){
    for(const [id,url] of Object.entries(read(folder,"sources") as Record<string,string>)){
      if(sources.has(id)){assert.equal(sources.get(id),url);continue;}
      sources.set(id,url);
      await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",id,url,now));
    }
    for(const n of numbers){
      const batch={...read(folder,"catalog-batch-"+n),reviewRef:ref};
      items.push(...batch.items);
      for(const status of ["imported","replayed"]){
        const result=await importReviewedCatalog(db,batch,ref,now);
        assert.ok(result.every(r=>r.status===status));
      }
    }
  }
  assert.equal(items.length,69);
  assert.equal(new Set(items.map(i=>i.event.id)).size,69);
  assert.equal(new Set(items.map(i=>i.sourceId+"|"+i.occurrenceKey)).size,69);
  return items.map(i=>i.event);
}

test("V4 preview without storage fails closed, no raw errors, invalid cursors precede DB access",async t=>{
  const env=process.env;
  t.after(()=>{process.env=env;});
  process.env={NODE_ENV:"test",WORKSPACE_DB_PROVIDER:"neon"};
  const logs=t.mock.method(console,"error",()=>{});
  const a=request("catalog/events?limit=12"), b=request("concerts?limit=6");
  assert.equal((await catalog(a)).status,503);
  process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED="1";
  for(const runtime of [undefined,"","not-a-url-PRIVATE_SENTINEL"]){
    if(runtime!==undefined)process.env.WORKSPACE_RUNTIME_DATABASE_URL=runtime;
    for(const [res,code] of [[await catalog(a),"SERVICE_UNAVAILABLE"],[await concerts(b),"WORKSPACE_UNAVAILABLE"]] as const){
      assert.equal(res.status,503);
      assert.equal(res.headers.get("cache-control"),"no-store");
      const body=await res.json();
      assert.equal(body.error.code,code);
      assert.doesNotMatch(JSON.stringify(body),/PRIVATE_SENTINEL|DATABASE_URL/);
    }
  }
  const messages=JSON.stringify(logs.mock.calls.map(c=>c.arguments));
  assert.match(messages,/catalog_disabled/);
  assert.match(messages,/database_config/);
  assert.doesNotMatch(messages,/PRIVATE_SENTINEL/);
  for(const cursor of ["","bad","123="]){
    assert.equal((await concerts(request("concerts?cursor="+cursor))).status,400);
    assert.equal((await catalog(request("catalog/events?cursor="+cursor))).status,400);
  }
});

test("V4 SQL diagnostics expose only a fixed server-side reason",async t=>{
  const logs=t.mock.method(console,"error",()=>{});
  for(const [state,reason] of [["42P01","database_schema"],["42501","database_permissions"],["28P01","database_auth"]]){
    const api=createConcertControllers(()=>({
      async query(){throw Error("unexpected query");},
      async batch(){throw new PostgresOperationError(state);},
    }));
    const res=await api.list(request("concerts?keyword=PRIVATE_SENTINEL"));
    assert.equal(res.status,503);
    assert.doesNotMatch(await res.text(),new RegExp(state+"|"+reason+"|PRIVATE_SENTINEL"));
    assert.deepEqual(logs.mock.calls.at(-1)?.arguments,["catalog_unavailable",{route:"concerts",stage:"database_read",reason}]);
  }
});

test("V4 GET routes page 69 schedules / 18 concerts, filter, revoke and expire without provider access",async t=>{
  const db=new SqliteWorkspace();
  const env=process.env;
  t.after(()=>{db.close();process.env=env;});
  process.env={NODE_ENV:"test",EVENTLINK_CATALOG_DB_FIRST_ENABLED:"1"};
  t.mock.timers.enable({apis:["Date"],now:Date.parse(now)});
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("provider offline");});
  const events=await releaseFixture(db);
  configureWorkspaceDb(db);
  const queries=t.mock.method(db,"query"), batches=t.mock.method(db,"batch");
  async function page(path:string){
    const res=await (path.startsWith("concerts")?concerts:catalog)(request(path));
    assert.equal(res.status,200);
    assert.equal(res.headers.get("cache-control"),"no-store");
    assert.equal(res.headers.get("set-cookie"),null);
    const {data}=await res.json();
    const ids:string[]=data.events?.map((e:{id:string})=>e.id)??data.items.map((i:{event:{id:string}})=>i.event.id);
    return {ids,next:data.nextCursor as string|null};
  }
  for(const [path,size,total] of [["catalog/events",12,69],["concerts",6,18]] as const){
    const ids:string[]=[];
    let cursor:string|null=null;
    do{
      const before=queries.mock.callCount()+batches.mock.callCount();
      const p=await page(path+"?limit="+size+(cursor?"&cursor="+cursor:""));
      assert.equal(p.ids.length,Math.min(size,total-ids.length));
      assert.ok(queries.mock.callCount()+batches.mock.callCount()-before<=2);
      ids.push(...p.ids);
      cursor=p.next;
      assert.equal(Boolean(cursor),ids.length<total);
    }while(cursor);
    const expected=events.filter(e=>size===12||e.category==="concert").sort((a,b)=>
      a.startsAt!.localeCompare(b.startsAt!)||a.id.localeCompare(b.id));
    assert.deepEqual(ids,expected.map(e=>e.id));
  }
  const listing=batches.mock.calls.flatMap(call=>call.arguments[0]).find(s=>s.sql.includes("LEFT JOIN workspace_concert_meta"));
  assert.ok(listing);
  const plan=db.sqlite.prepare("EXPLAIN QUERY PLAN "+listing.sql).all(...(listing.params??[]));
  assert.match(JSON.stringify(plan),/workspace_concert_events_start/);
  assert.doesNotMatch(JSON.stringify(plan),/USE TEMP B-TREE FOR ORDER BY/);
  for(const path of ["catalog/events","concerts"]){
    assert.equal((await page(path+"?city=HaNoi")).ids.length,path==="concerts"?6:10);
    assert.equal((await page(path+"?city=Quang+Ninh")).ids.length,path==="concerts"?1:9);
    assert.equal((await page(path+"?city=Ha+Long")).ids.length,path==="concerts"?1:2);
    assert.equal((await page(path+"?keyword=dong+nai")).ids.length,1);
  }
  assert.equal((await page("catalog/events?city=TPHCM")).ids.length,6);
  assert.equal((await page("catalog/events?categories=concert&city=Da+Nang")).ids.length,5);
  const shows=(await page("catalog/events?keyword=David+Larible")).ids;
  assert.equal(new Set(shows).size,4);
  assert.equal(new Set(events.filter(e=>shows.includes(e.id)).map(e=>e.startsAt)).size,4);
  const damaged=await db.query(sql("UPDATE workspace_concert_meta SET artist_names_json=? RETURNING event_id","{invalid"));
  assert.ok(damaged.rows.length>0);
  assert.equal((await page("concerts?limit=6")).ids.length,6);
  process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
  for(const path of ["catalog/events","concerts"])assert.deepEqual((await page(path)).ids,[]);
  delete process.env.EVENTLINK_MANUAL_CATALOG_URLS;
  assert.equal((await page("concerts?limit=6")).ids.length,6);
  // The Can Tho show has no end. Dong Nai continues until 00:15 ICT.
  for(const [at,canTho,dongNai] of [
    ["2026-12-31T16:59:59.999Z",1,1],
    ["2026-12-31T17:00:00.000Z",0,1],
    ["2026-12-31T17:15:00.000Z",0,0],
  ] as const){
    t.mock.timers.setTime(Date.parse(at));
    for(const path of ["catalog/events?categories=concert&","concerts?"]){
      assert.equal((await page(path+"city=Can+Tho")).ids.length,canTho);
      assert.equal((await page(path+"city=Dong+Nai")).ids.length,dongNai);
    }
  }
  t.mock.timers.setTime(Date.parse("2027-04-01T17:00:00.000Z"));
  for(const path of ["catalog/events","concerts"])assert.deepEqual((await page(path)).ids,[]);
  assert.equal(network.mock.callCount(),0);
  assert.equal((await db.query(sql("SELECT * FROM workspace_quota WHERE bucket LIKE 'retrieval:%'"))).rows.length,0);
});

test("V4 recommendations retain reviewed province matches without widening locality searches", async t => {
  const db = new SqliteWorkspace();
  t.after(() => db.close());
  await releaseFixture(db);
  const clock = Date.parse(now);
  for (const city of ["Quảng Ninh", "Tinh Lang Son", "Đắk Lắk", "Điện Biên", "TPHCM", "Hạ Long"]) {
    const prefs = { ...defaults, city };
    const query = constraints(prefs, "vi", clock);
    const { events } = await queryCatalog(db, query, now, { limit: 20 });
    assert.ok(events.length, city);
    const candidates = events.map(event => ({event, persisted: true, origin: "catalog" as const}));
    const picks = selectPicks(candidates, prefs, query, clock);
    assert.deepEqual(picks.map(p => p.event.id), events.slice(0, 5).map(e => e.id), city);
    if (city === "Quảng Ninh") {
      const foreign = candidates.map(item => ({...item, event: {...item.event, country: "US"}}));
      assert.equal(selectPicks(foreign, prefs, query, clock).length, 0);
      const narrow = { ...prefs, city: "Hạ Long" };
      const local = selectPicks(candidates, narrow, constraints(narrow, "vi", clock), clock);
      assert.deepEqual(local.map(p => p.event.city), ["Hạ Long", "Hạ Long"]);
    }
  }
});
