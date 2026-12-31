import assert from "node:assert/strict";
import {test} from "node:test";
import {SqliteWorkspace} from "./sqlite-adapter.ts";
import {eventFixture,T0,tick} from "./fixtures.ts";
import {catalogEventStatements,getCatalogEvent} from "../../src/server/db/catalog.ts";
import {queryCatalog} from "../../src/server/db/catalog-search.ts";
import {listConcerts} from "../../src/server/db/concerts/catalog.ts";

test("explicit official pauses precede paging, sold out stays, later reinstatement preserves history",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const write=async(id:string,state:string,at=T0)=>{
    const e=eventFixture({id,at,status:"SOLD_OUT"});
    e.category="concert";
    const proof=e.evidence[0];
    e.evidence.push({...proof,id:id+"-identity",claim:"event_identity"});
    if(state)e.evidence.push({...proof,id:id+"-"+state,claim:"event_lifecycle",excerpt:"eventStatus="+state});
    await db.batch(catalogEventStatements(e,at));
  };
  await write("a","EventCancelled");
  await write("b","EventPostponed");
  await write("c","");
  const page=async(at:string)=>(await queryCatalog(db,{locale:"vi"},at,{limit:1})).events.map(e=>e.id);
  assert.deepEqual(await page(T0),["c"]);
  const concerts=await listConcerts(db,new Request("https://example.org/api/concerts?limit=1"),T0);
  assert.deepEqual(concerts.items.map(i=>i.event.id),["c"]);
  assert.ok(await getCatalogEvent(db,"a",T0));
  await write("b","EventRescheduled",tick(1));
  assert.deepEqual(await page(tick(1)),["b"]);
  assert.equal(db.sqlite.prepare("SELECT count(*) n FROM workspace_evidence WHERE event_id='b' AND claim='event_lifecycle'").get()?.n,2);
});
