import assert from "node:assert/strict";
import { test } from "node:test";
import { createEventControllers } from "../../src/server/events/controller.ts";
import { EventService } from "../../src/server/events/service.ts";
import { one } from "../../src/server/db/client.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";

// Synthetic providers only. A pending promise keeps the cold lookups overlapping.
const now="2026-12-29T00:00:00.000Z";
const used=async(db:SqliteWorkspace)=>(await one<{used:number}>(db,
  "SELECT used FROM workspace_quota WHERE bucket='retrieval:provider-month'"))?.used;
function api(db:SqliteWorkspace,service:EventService){
  const controller=createEventControllers({db:()=>db,service,clock:()=>now,catalogFirst:false});
  return (signal?:AbortSignal,city="Hanoi")=>controller.search(new Request("https://fixture.invalid/api/events/search",{
    method:"POST",headers:{"content-type":"application/json"},signal,
    body:JSON.stringify({city,keyword:"synthetic",locale:"en"}),
  }));
}

test("B4 identical cold HTTP requests share one charge, independent cancellation and warm cache",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const entered=Promise.withResolvers<void>(),release=Promise.withResolvers<void>();
  let calls=0;
  const service=new EventService({providers:[{name:"tavily",async search(){
    calls++;entered.resolve();await release.promise;return [];
  }}]});
  const search=api(db,service);
  const abort=new AbortController();
  const first=search(abort.signal);
  const rest=Promise.all([search(),search(),search()]);
  await entered.promise;
  await new Promise<void>(resolve=>setImmediate(resolve));
  abort.abort();
  await new Promise<void>(resolve=>setImmediate(resolve));
  release.resolve();
  const results=await rest;
  assert.equal(calls,1);
  assert.equal((await first).status,504);
  assert.deepEqual(results.map(r=>r.status),[200,200,200]);
  assert.equal((await search()).status,200);
  assert.equal(await used(db),1);
  assert.equal(calls,1);
});

test("B4 failed shared call clears for retry and never unlocks Exa on transport failure",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  const calls:string[]=[];
  const service=new EventService({providers:[
    {name:"exa",async search(){calls.push("exa");return [];}},
    {name:"tavily",async search(){calls.push("tavily");if(calls.length===1)throw Error("synthetic");return [];}},
  ]});
  const search=api(db,service);
  const failed=await Promise.all([search(),search()]);
  assert.deepEqual(failed.map(r=>r.status),[503,503]);
  assert.equal((await search()).status,200);
  assert.deepEqual(calls,["tavily","tavily"]);
  assert.equal(await used(db),2);
});

test("B4 different database quota scopes and cities do not share pending work",async t=>{
  const a=new SqliteWorkspace(),b=new SqliteWorkspace();t.after(()=>{a.close();b.close();});
  const service=new EventService({providers:[{name:"tavily",async search(){
    await new Promise<void>(resolve=>setImmediate(resolve));return [];
  }}]});
  const first=api(a,service),second=api(b,service);
  const results=await Promise.all([first(),second(),first(undefined,"Danang")]);
  assert.ok(results.every(r=>r.status===200));
  assert.equal(await used(a),2);
  assert.equal(await used(b),1);
});
