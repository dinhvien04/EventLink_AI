import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {sql, type WorkspaceDb} from "../../src/server/db/client.ts";
import {importReviewedCatalog} from "../../src/server/db/catalog-import.ts";
import {mapParams} from "../../src/server/db/catalog-map.ts";
import {queryCatalog} from "../../src/server/db/catalog-search.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";

const read=(file:string)=>JSON.parse(readFileSync("docs/"+file+".json","utf8"));
const folder="data/research/nationwide-research-round2/release/";
const now="2027-01-01T00:00:00.000Z";

// Only a rehearsal on an empty fixture. No runtime import path for pending points.
async function rehearse(db:WorkspaceDb) {
  const reviewRef="https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40);
  for (const [id,url] of Object.entries(read(folder+"sources") as Record<string,string>))
    await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",id,url,now));
  for (const n of ["04","05"])
    await importReviewedCatalog(db,{...read(folder+"catalog-batch-"+n),reviewRef},reviewRef,now);
  for (const p of read("data/sprint5/locations")) {
    assert.equal(p.status,"PENDING_REVIEW");
    assert.ok(p.verifiedAt<now && now<p.expiresAt);
    assert.equal(new URL(p.policyUrl).hostname,new URL(p.sourceUrl).hostname);
    await db.query(sql("INSERT INTO workspace_catalog_locations VALUES(?,?,?,?,?,?,?,?,?)",
      p.eventId,p.venue,p.city,p.latitudeE6,p.longitudeE6,p.sourceUrl,p.permissionRef,p.verifiedAt,p.expiresAt));
  }
}

test("release 04/05 + licensed venue points in isolation respect radius, expiry and source revocation",async t=>{
  const db=new SqliteWorkspace();
  const env=process.env;
  t.after(()=>{db.close();process.env=env;});
  process.env={NODE_ENV:"test"};
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
  await rehearse(db);
  const page=(body:unknown,at=now)=>{
    const {search,map,limit}=mapParams(body);
    return queryCatalog(db,search,at,{map,limit});
  };
  const bbox=[105,20,108,22];
  assert.equal((await page({bbox})).events.length,2);
  const near={latitude:21.021,longitude:105.764,radiusKm:2};
  const stadium=await page({near});
  assert.deepEqual(stadium.events.map(e=>e.venue),["Sân vận động Mỹ Đình"]);
  assert.deepEqual((await page({bbox},"2027-01-03T00:00:00.000Z")).events.map(e=>e.city),["Vân Đồn"]);
  process.env.EVENTLINK_MANUAL_CATALOG_URLS="[]";
  assert.equal((await page({bbox})).events.length,0);
});
