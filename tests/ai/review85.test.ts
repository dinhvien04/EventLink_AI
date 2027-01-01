import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import {concierge,type ChatTurn} from "../../src/lib/concierge-runtime.ts";
import type {Event} from "../../src/contracts/eventlink.ts";

const now=Date.parse("2027-01-01T08:00:00Z");
const ask=(q:string,history:ChatTurn[]=[])=>concierge(q,history,"vi",new AbortController().signal);
function catalog(t:TestContext,events:Event[]=[]){
  t.mock.method(Date,"now",()=>now);
  const queries:URLSearchParams[]=[];
  t.mock.method(globalThis,"fetch",async (path:string)=>{
    if(path.startsWith("/api/events/"))return Response.json({ok:true,data:{event:events.find(e=>path.endsWith("/"+e.id))}});
    assert.ok(path.startsWith("/api/catalog/events?"),path);
    queries.push(new URL(path,"https://fixture.test").searchParams);
    return Response.json({ok:true,data:{events,evidence:[],persistedEventIds:events.map(e=>e.id),
      warnings:[],freshness:{checkedAt:null,stale:true},nextCursor:null}});
  });
  return queries;
}
test("P0 supplied OCP district and province trigger a search",async t=>{
  const queries=catalog(t);
  const out=await ask("OCP2 Hưng Yên tối nay có concert nào?");
  assert.equal(queries[0]?.get("city"),"Hưng Yên");
  assert.equal(queries[0].get("keyword"),"Ocean Park 2");
  assert.equal(out.local?.turn.evening,true);
  assert.doesNotMatch(out.response.answer,/thêm tỉnh/);
});
test("P0 parking extracts the named show, venue and explicit day without inventing a lot",async t=>{
  const queries=catalog(t);
  const out=await ask("Concert ABC ở Mỹ Đình ngày 20/02/2027 có chỗ gửi xe không?");
  assert.equal(queries[0]?.get("dateFrom"),"2027-02-20");
  assert.match(queries[0].get("keyword")!,/abc/i);
  assert.equal(out.local?.turn.near,"my dinh");
  assert.match(out.response.answer,/chưa xác minh/i);
  assert.doesNotMatch(out.response.answer,/ngày nào|sự kiện nào|\d+ ?đ/);
});
test("P0 clarification fills city without replacing the search",async t=>{
  const queries=catalog(t);
  const first=await ask("OCP2 tối nay có concert miễn phí nào?");
  assert.equal(queries.length,0);
  const second=await ask("Hưng Yên.",[first]);
  assert.deepEqual(Object.fromEntries(queries[0]),{limit:"20",locale:"vi",city:"Hưng Yên",keyword:"Ocean Park 2",
    dateFrom:"2027-01-01",dateTo:"2027-01-01",freeOnly:"true",categories:"concert"});
  assert.equal(second.local?.turn.evening,true);
});
