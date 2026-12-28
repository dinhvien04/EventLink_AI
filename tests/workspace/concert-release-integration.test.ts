import { test } from "node:test";
import assert from "node:assert/strict";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { sql } from "../../src/server/db/client.ts";
import { runConcertSync } from "../../src/server/db/concerts/sync.ts";
import { listConcerts } from "../../src/server/db/concerts/catalog.ts";
import { collectConcertBatch } from "../../src/server/concerts/collector.ts";
import { calendarTime, concertCalendar } from "../../src/lib/concert-calendar.ts";
import { FIXTURE_TIME, fixtureEvent, fixturePage } from "../events/fixtures.ts";

test("real collector -> persisted catalog -> VI/EN sale calendar shares exact evidence and rejects malformed or mismatched times",async t=>{
 const env=process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;
 process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS="organizer.fixture.example.org";
 t.after(()=>{if(env===undefined)delete process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS;else process.env.EVENTLINK_OFFICIAL_ORGANIZER_HOSTS=env;});
 const url="https://organizer.fixture.example.org/release";
 const cases=[
  {name:"valid",end:"2026-12-30T12:00:00+07:00",mismatch:false,expected:"2026-12-29T05:00:00.000Z"},
  {name:"invalid end",end:"2026-12-32T12:00:00+07:00",mismatch:false,expected:null},
  {name:"mismatched metadata",end:"2026-12-30T12:00:00+07:00",mismatch:true,expected:null}
 ];
 for(const c of cases){
  const db=new SqliteWorkspace();
  try{
   await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,?,1,?)","source",url,"event",FIXTURE_TIME));
   const report=await runConcertSync(db,async(s,o)=>{
    const result=await collectConcertBatch(s,{...o,reader:async(u,budget)=>{
     assert.equal(u,url);budget.useRead();
     return fixturePage(fixtureEvent({"@type":"MusicEvent",name:"SYNTHETIC concert integration",
      offers:{"@type":"Offer",name:"Synthetic General",price:100000,priceCurrency:"VND",
       availabilityStarts:"2026-12-29T12:00:00+07:00",availabilityEnds:c.end}}),u,FIXTURE_TIME);
    }});
    assert.equal(result.items.length,1,c.name);
    if(c.mismatch)result.items[0].onSaleAt="2027-02-01T00:00:00.000Z";
    return result;
   },{now:()=>FIXTURE_TIME});
   assert.equal(report.saved,1,c.name);
   assert.equal(report.status,c.expected?"success":"partial",c.name);
   const catalog=await listConcerts(db,new Request("https://fixture.example.org/api/concerts"),FIXTURE_TIME);
   assert.equal(catalog.items.length,1,c.name);
   const item=catalog.items[0];
   assert.equal(item.onSaleAt,c.expected,c.name);
   assert.equal(calendarTime(item,"sale",Date.parse(FIXTURE_TIME)),c.expected,c.name);
   for(const locale of ["vi","en"] as const){
    const ics=concertCalendar(item,"sale",locale,new Date(FIXTURE_TIME));
    if(c.expected){
     assert.match(ics!.text,/DTSTART:20261229T050000Z\r\n/);
     assert.ok(ics!.text.includes("URL:"+url));
    }else assert.equal(ics,null,c.name);
   }
  }finally{db.close();}
 }
});
