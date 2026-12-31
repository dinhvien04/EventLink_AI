import {venuePoint, type MapEvent} from "../../src/lib/event-map.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {POST} from "../../src/app/api/catalog/map/route.ts";
import {catalogEventStatements} from "../../src/server/db/catalog.ts";
import {configureWorkspaceDb,encodeRestStatement,sql} from "../../src/server/db/client.ts";
import {encodePostgresStatement} from "../../src/server/db/neon.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {eventFixture,T0,tick} from "./fixtures.ts";

const near={latitude:21,longitude:105,radiusKm:2};
const bbox=[104,20,106,22];
const request=(data:unknown)=>POST(new Request("https://fixture.invalid/api/catalog/map",{
 method:"POST",headers:{"Content-Type":"application/json",origin:"https://fixture.invalid"},body:JSON.stringify(data),
}));

test("map requires explicit enablement, bounded input and a valid keyset",async t=>{
 const env=process.env;t.after(()=>{process.env=env;});process.env={NODE_ENV:"test"};
 for(const body of [{},{bbox:[2,3,1,4]},{bbox,limit:21},{bbox,extra:true},{near:{...near,radiusKm:9}},
   {near:{...near,latitude:91}},{near,cursor:"bad"},{bbox,filters:{maxBudget:-1}}]){
    assert.equal((await request(body)).status,400);
 }
 assert.equal((await request({bbox})).status,503);
});

test("reviewed points only, distance before paging, ties, venue changes and expiry",async t=>{
 const db=new SqliteWorkspace(),env=process.env;
 t.after(()=>{db.close();process.env=env;});
 process.env={...env,EVENTLINK_CATALOG_DB_FIRST_ENABLED:"1",EVENTLINK_CATALOG_MAP_ENABLED:"1"};
 t.mock.timers.enable({apis:["Date"],now:Date.parse(T0)});
 db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
 configureWorkspaceDb(db);
 for(const [id,latitude] of [["d",21050000],["b",21010000],["a",21010000],["c",21000000],["missing",null]] as const){
   const e=eventFixture({id});e.evidence[0].claim="event_identity";e.offers=[];
   await db.batch(catalogEventStatements(e,T0));
   if(latitude)await db.query(sql("INSERT INTO workspace_catalog_locations VALUES(?,?,?,?,?,?,?,?,?)",
     id,e.venue,e.city,latitude,105000000,e.officialUrl,"test-review",T0,tick(1)));
 }
 const query=t.mock.method(db,"query");
 async function page(body:unknown){
   const res=await request(body);
   assert.equal(res.status,200);
   assert.equal(res.headers.get("cache-control"),"no-store");
   assert.equal(res.headers.get("set-cookie"),null);
   return (await res.json()).data as {events:(MapEvent & {location:NonNullable<MapEvent["location"]>})[];nextCursor:string|null};
 }
 const first=await page({near,bbox,limit:2,filters:{city:"Hanoi",categories:["education"]}});
 const stmt=query.mock.calls[0].arguments[0];
 encodePostgresStatement(stmt);encodeRestStatement(stmt);
 assert.deepEqual(first.events.map(e=>e.id),["c","a"]);
 assert.equal(first.events[0].location.distanceKm,0);
 assert.deepEqual(venuePoint(first.events[0],Date.parse(T0)),{verifiedAt:T0,latitude:21,longitude:105,sourceUrl:first.events[0].location.sourceUrl});
 assert.ok(Math.abs(first.events[1].location.distanceKm!-1.112)<0.001);
 assert.ok(first.nextCursor);
 const second=await page({near,bbox,limit:2,cursor:first.nextCursor});
 assert.deepEqual(second.events.map(e=>e.id),["b"]);assert.equal(second.nextCursor,null);
 assert.equal((await page({near:{...near,radiusKm:10}})).events.length,4);
 assert.equal((await page({bbox:[104,20,106,21.005]})).events.length,1);
 assert.equal((await page({bbox,filters:{freeOnly:true}})).events.length,0);
 await db.query(sql("UPDATE workspace_events SET venue='moved' WHERE id='a'"));
 await db.query(sql("UPDATE workspace_catalog_locations SET source_url='https://localhost/a' WHERE event_id='b'"));
 assert.deepEqual((await page({bbox})).events.map(e=>e.id),["c","d"]);
 t.mock.timers.setTime(Date.parse(tick(1)));
 assert.equal((await page({bbox})).events.length,0);
 assert.equal((await db.query(sql("SELECT * FROM workspace_sessions"))).rows.length,0);
});
