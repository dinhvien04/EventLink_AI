import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test,type TestContext} from "node:test";
import {GET} from "../../src/app/api/catalog/events/route.ts";
import {catalogEventStatements} from "../../src/server/db/catalog.ts";
import {configureWorkspaceDb,sql} from "../../src/server/db/client.ts";
import {mapParams} from "../../src/server/db/catalog-map.ts";
import {catalogQueryParams,queryCatalog} from "../../src/server/db/catalog-search.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {eventFixture,officialEvidence,T0,tick} from "./fixtures.ts";

const url=(query:string)=>new URL("https://fixture.invalid/api/catalog/events?"+query);

async function setup(t:TestContext){
  const db=new SqliteWorkspace(),env=process.env;
  t.after(()=>{db.close();process.env=env;});
  process.env={...env,EVENTLINK_CATALOG_DB_FIRST_ENABLED:"1",EVENTLINK_CATALOG_RELATIONS_ENABLED:"1"};
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
  db.sqlite.exec(readFileSync("migrations/neon/0011_catalog_relations.sql","utf8").split("-- PostgreSQL-only")[0].replaceAll("CREATE OR REPLACE VIEW","CREATE VIEW"));
  db.sqlite.exec(`
    INSERT INTO workspace_catalog_programs VALUES('p','Festival');
    INSERT INTO workspace_catalog_venues VALUES('v','Fixture venue','Hà Nội','VN');
    INSERT INTO workspace_catalog_artists VALUES('a','Artist'),('other','Artist');`);
  await db.query(sql("INSERT INTO workspace_venue_points VALUES('v',21000000,105000000,?,?,?, ?,NULL)",
    "https://workspace.fixture.example.org/point","operator-note",T0,tick(60)));
  for(const [index,id] of ["first","second","unapproved"].entries()){
    const e=eventFixture({id,price:50000+index*10000});
    e.title="Festival";
    e.category="concert";
    e.startsAt=tick(20+index*4);
    e.endsAt=tick(22+index*4);
    e.evidence.push({...officialEvidence(T0,"identity"),claim:"event_identity"},
      {...officialEvidence(T0,"performers"),claim:"artist_names",excerpt:"performer.name=Artist"});
    await db.batch([...catalogEventStatements(e,T0),
      sql("INSERT INTO workspace_catalog_sessions VALUES(?,'p','v',?,'internal-review')",id,T0),
      sql("INSERT INTO workspace_session_artists VALUES(?,?,1,'performers')",id,index===2?"other":"a")]);
    if(index<2)await db.query(sql("INSERT INTO workspace_session_point_grants VALUES(?,'v',?,?,0,NULL)",id,T0,tick(index+1)));
  }
  const page=async(query:string)=>{
    const {search,...options}=catalogQueryParams(url(query));
    return queryCatalog(db,search,T0,options);
  };
  const {map,search}=mapParams({bbox:[104,20,106,22]});
  const markers=async(now=T0)=>(await queryCatalog(db,search,now,{map})).events.map(e=>e.id);
  return {db,page,markers};
}

test("one program, three separate sessions and prices, two distinct same-name performers",async t=>{
  const {db,page}=await setup(t);
  configureWorkspaceDb(db);
  t.mock.timers.enable({apis:["Date"],now:Date.parse(T0)});
  const first=await page("programId=p&venueId=v&artistId=a&limit=1");
  assert.deepEqual(first.events[0].session,{id:"first",programId:"p",venueId:"v",artists:[{id:"a",name:"Artist"}]});
  assert.ok(first.nextCursor);
  const second=await page("artistId=a&limit=1&cursor="+first.nextCursor);
  assert.deepEqual(second.events.map(e=>e.id),["second"]);
  assert.equal(second.nextCursor,null);
  assert.equal(first.events[0].offers[0].priceMin,50000);
  assert.equal(second.events[0].offers[0].priceMin,60000);
  const api=await GET(new Request(url("artistId=other")));
  assert.equal(api.status,200);
  const data=await api.json();
  assert.deepEqual(data.data.events.map((e:{id:string})=>e.id),["unapproved"]);
  assert.doesNotMatch(JSON.stringify(data),/operator-note|internal-review/);
  assert.equal((await GET(new Request(url("artistId=a&artistId=b")))).status,400);
  assert.throws(()=>catalogQueryParams(url("venueId=bad%20id")));
  assert.equal((await page("programId=p&venueId=missing")).events.length,0);
});

test("a single point needs a separate live grant for every session, including on revocation",async t=>{
  const {db,markers}=await setup(t);
  assert.deepEqual(await markers(),["first","second"]);
  assert.deepEqual(await markers(tick(1)),["second"]);
  await db.query(sql("UPDATE workspace_session_point_grants SET revoked_at=? WHERE event_id='second'",T0));
  assert.deepEqual(await markers(),["first"]);
  await db.query(sql("UPDATE workspace_venue_points SET revoked_at=?",T0));
  assert.deepEqual(await markers(),[]);
});

test("edits, missing legacy permission and stale artist proof fail closed",async t=>{
  const {db,page,markers}=await setup(t);
  await db.query(sql("UPDATE workspace_session_point_grants SET legacy=1 WHERE event_id='second'"));
  assert.deepEqual(await markers(),["first"]);
  await db.query(sql("UPDATE workspace_events SET venue='New stage' WHERE id='first'"));
  assert.deepEqual(await markers(),[]);
  await db.query(sql("UPDATE workspace_evidence SET excerpt='performer.name=Different' WHERE id='performers'"));
  assert.equal((await page("artistId=a")).events.length,0);
  await db.query(sql("UPDATE workspace_events SET updated_at=? WHERE id='second'",tick(1)));
  assert.deepEqual((await page("programId=p")).events.map(e=>e.id),["first","unapproved"]);
  assert.equal((await page("")).events.length,3);
});

test("disabled rollout keeps old API and map SQL without any dependency on 0011",async t=>{
  const {db,markers,page}=await setup(t);
  delete process.env.EVENTLINK_CATALOG_RELATIONS_ENABLED;
  db.sqlite.exec("DROP VIEW workspace_public_session_points; DROP VIEW workspace_public_session_artists; DROP VIEW workspace_public_sessions");
  assert.throws(()=>catalogQueryParams(url("programId=p")));
  assert.ok((await page("")).events.every(e=>!("session" in e)));
  assert.deepEqual(await markers(),[]);
});
