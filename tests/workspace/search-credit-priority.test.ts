import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventControllers } from '../../src/server/events/controller.ts';
import { EventService } from '../../src/server/events/service.ts';
import { configuredLimits, LimitGate } from '../../src/server/search/limits.ts';
import { RetrievalError, type SearchProvider } from '../../src/server/search/types.ts';
import { createWorkspaceEventGateway } from '../../src/server/db/event-gateway.ts';
import { SqliteWorkspace } from './sqlite-adapter.ts';
import { reserveQuota, cleanExpiredWorkspace } from '../../src/server/db/session.ts';
import { one } from '../../src/server/db/client.ts';
const at='2026-12-28T03:00:00.000Z',month='2026-12-01';
const args={locale:'vi',keyword:'SYNTHETIC event'};
function gateway(db:SqliteWorkspace,calls:string[],clock=()=>at,primaryError?:RetrievalError,onlyExa=false){
 const providers:SearchProvider[]=[{name:'exa',async search(){calls.push('exa');return [];}}];
 if(!onlyExa)providers.push({name:'tavily',async search(){calls.push('tavily');if(primaryError)throw primaryError;return [];}});
 const service=new EventService({providers,gate:new LimitGate(configuredLimits({}),()=>Date.parse(clock())),reader:async()=>{throw Error('no actual page read');},now:()=>Date.parse(clock())});
 return createWorkspaceEventGateway(db,service,clock);
}
const used=async(db:SqliteWorkspace,bucket:string,period=month)=>(await one<{used:number}>(db,'SELECT used FROM workspace_quota WHERE bucket=? AND period=?',bucket,period))?.used??0;
test('Tavily is first regardless of registration order and Exa is not used for zero hits or a transient failure',async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 await gateway(db,calls).searchEvents(args);
 await gateway(db,calls,()=>at,new RetrievalError('RATE_LIMIT',1000)).searchEvents(args);
 await gateway(db,calls,()=>at,new RetrievalError('UNAVAILABLE')).searchEvents(args);
 assert.deepEqual(calls,['tavily','tavily','tavily']);
 assert.equal(await used(db,'retrieval:provider-month'),3);
 assert.equal(await used(db,'retrieval:provider-month:tavily'),3);
 assert.equal(await used(db,'retrieval:provider-month:exa'),0);
});

test('independent instances reserve the last Tavily credit then Exa, no overspend at the exact 3000 cap',async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 assert.equal(await reserveQuota(db,'retrieval:provider-month:tavily',1000,month,999),true);
 assert.equal(await reserveQuota(db,'retrieval:provider-month:exa',2000,month,1999),true);
 assert.equal(await reserveQuota(db,'retrieval:provider-month',3000,month,2998),true);
 assert.equal(await reserveQuota(db,'retrieval:provider-month:lane:automatic',600,month,600),true);
 const results=await Promise.allSettled(Array.from({length:4},()=>gateway(db,calls).searchEvents(args)));
 assert.equal(calls.filter(p=>p==='tavily').length,1);
 assert.equal(calls.filter(p=>p==='exa').length,1);
 assert.equal(calls.length,2);
 assert.ok(results.some(r=>r.status==='fulfilled'));
 assert.equal(await used(db,'retrieval:provider-month:tavily'),1000);
 assert.equal(await used(db,'retrieval:provider-month:exa'),2000);
 assert.equal(await used(db,'retrieval:provider-month'),3000);
 assert.equal(await used(db,'retrieval:provider-day',at.slice(0,10)),2);
 await cleanExpiredWorkspace(db,at);
 assert.equal(await used(db,'retrieval:provider-month:tavily'),1000);
 const next='2027-01-01T00:00:00.000Z';
 await cleanExpiredWorkspace(db,next);
 await gateway(db,calls,()=>next).searchEvents(args);
 assert.equal(calls.at(-1),'tavily');
 assert.equal(await used(db,'retrieval:provider-month:tavily','2027-01-01'),1);
 assert.equal(await used(db,'retrieval:provider-month:exa','2027-01-01'),0);
});

test('upstream credit refusal persists across cold instances but does not fabricate a full 1000 used',async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 await gateway(db,calls,()=>at,new RetrievalError('QUOTA')).searchEvents(args);
 assert.deepEqual(calls,['tavily','exa']);
 await gateway(db,calls).searchEvents(args);
 assert.deepEqual(calls,['tavily','exa','exa']);
 assert.equal(await used(db,'retrieval:provider-month:tavily'),1);
 assert.equal(await used(db,'retrieval:provider-month:refused:tavily'),1);
 assert.equal(await used(db,'retrieval:provider-month:exa'),2);
 assert.equal(await used(db,'retrieval:provider-month'),3);
});

test('missing Tavily key or shared daily budget is not a reason to consume Exa',async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 const missing=await gateway(db,calls,()=>at,undefined,true).searchEvents(args);
 assert.ok(missing.warnings.includes('TAVILY_PRIMARY_NOT_EXHAUSTED'));
 assert.deepEqual(calls,[]);
 await reserveQuota(db,'retrieval:provider-day',120,at,120);
 await assert.rejects(gateway(db,calls).searchEvents(args),/budget exhausted/);
 assert.deepEqual(calls,[]);
 assert.equal(await used(db,'retrieval:provider-month:tavily'),0);
 assert.equal(await used(db,'retrieval:provider-month:exa'),0);
});

test('findOfficialSource uses exactly one reservation and shares the priority policy',async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 await gateway(db,calls).findOfficialSource({eventName:'SYNTHETIC event',locale:'vi'});
 assert.deepEqual(calls,['tavily']);
 assert.equal(await used(db,'retrieval:provider-month'),1);
 assert.equal(await used(db,'retrieval:provider-month:tavily'),1);
 assert.equal(await used(db,'retrieval:provider-day',at.slice(0,10)),1);
});

test("a late upstream refusal latches only the reserved UTC month; new month starts with Tavily",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 let now="2026-12-31T23:59:59.000Z";
 const calls:string[]=[];
 const service=new EventService({providers:[
  {name:"tavily",async search(){calls.push("tavily");now="2027-01-01T00:00:01.000Z";throw new RetrievalError("QUOTA");}},
  {name:"exa",async search(){calls.push("exa");return [];}},
 ],gate:new LimitGate(configuredLimits({}),()=>Date.parse(now))});
 await createWorkspaceEventGateway(db,service,()=>now).searchEvents(args);
 assert.deepEqual(calls,["tavily"]);
 assert.equal(await used(db,"retrieval:provider-month:refused:tavily"),1);
 assert.equal(await used(db,"retrieval:provider-month:refused:tavily","2027-01-01"),0);
 await gateway(db,calls,()=>now).searchEvents(args);
 assert.deepEqual(calls,["tavily","tavily"]);
});

test("cached hit consumes no extra credit",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 const g=gateway(db,calls);
 await g.searchEvents(args); await g.searchEvents(args);
 assert.deepEqual(calls,["tavily"]);
 assert.equal(await used(db,"retrieval:provider-month"),1);
});

test("auth or access refusal never unlocks Exa",async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());const calls:string[]=[];
 for(const code of ["AUTHENTICATION","ACCESS_DENIED","INVALID_REQUEST"] as const)
  await gateway(db,calls,()=>at,new RetrievalError(code)).searchEvents(args);
 assert.deepEqual(calls,["tavily","tavily","tavily"]);
 assert.equal(await used(db,"retrieval:provider-month:refused:tavily"),0);
});

test("terminal Exa authentication failure after primary cap maps to service outage, not quota", async t=>{
 const db=new SqliteWorkspace();t.after(()=>db.close());
 await reserveQuota(db,"retrieval:provider-month:tavily",1000,month,1000);
 const service=new EventService({providers:[
  {name:"tavily",async search(){assert.fail("primary exhausted");}},
  {name:"exa",async search(){throw new RetrievalError("AUTHENTICATION");}},
 ],gate:new LimitGate(configuredLimits({}),()=>Date.parse(at))});
 const controller=createEventControllers({db:()=>db,service,clock:()=>at});
 const result=await controller.search(new Request("https://fixture.example.org/api/events/search",{
  method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(args)
 }));
 assert.equal(result.status,503);
 const body=await result.json();
 assert.equal(body.error.code,"SERVICE_UNAVAILABLE");
 assert.ok(!JSON.stringify(body).includes("AUTHENTICATION"));
});

test("automatic reservations share global/provider caps and stop atomically at 600 without blocking manual search",async t=>{
 const {createSequentialSearchQuota,AUTO_DISCOVERY_BUCKET}=await import("../../src/server/db/search-quota.ts");
 const db=new SqliteWorkspace();t.after(()=>db.close());
 await reserveQuota(db,AUTO_DISCOVERY_BUCKET,600,month,599);
 const automatic=createSequentialSearchQuota(db,configuredLimits({}),()=>at,"automatic");
 const interactive=createSequentialSearchQuota(db,configuredLimits({}),()=>at);
 const outcomes=await Promise.allSettled([automatic.reserve("tavily"),automatic.reserve("tavily"),automatic.reserve("tavily")]);
 assert.equal(outcomes.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET),600);
 assert.equal(await used(db,"retrieval:provider-month"),1);
 assert.equal(await used(db,"retrieval:provider-month:tavily"),1);
 await assert.rejects(automatic.reserve("exa"),{code:"AUTO_DISCOVERY_QUOTA_EXCEEDED"});
 assert.equal(await used(db,"retrieval:provider-month:exa"),0);
 assert.equal((await interactive.reserve("tavily")).status,"reserved");
 assert.equal(await used(db,"retrieval:provider-month"),2);
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET),600);
 await cleanExpiredWorkspace(db,at);
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET),600);
 const next=createSequentialSearchQuota(db,configuredLimits({}),()=>"2027-01-01T00:00:00.000Z","automatic");
 assert.equal((await next.reserve("tavily")).status,"reserved");
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET,"2027-01-01"),1);
});

test("automatic Exa uses the same caps only after verified Tavily exhaustion",async t=>{
 const {createSequentialSearchQuota,AUTO_DISCOVERY_BUCKET}=await import("../../src/server/db/search-quota.ts");
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const q=createSequentialSearchQuota(db,configuredLimits({}),()=>at,"automatic");
 assert.equal((await q.reserve("exa")).status,"primary_not_exhausted");
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET),0);
 await reserveQuota(db,"retrieval:provider-month:tavily",1000,month,1000);
 await reserveQuota(db,"retrieval:provider-month",3000,month,1000);
 assert.equal((await q.reserve("tavily")).status,"exhausted");
 assert.equal((await q.reserve("exa")).status,"reserved");
 assert.equal(await used(db,AUTO_DISCOVERY_BUCKET),1);
 assert.equal(await used(db,"retrieval:provider-month:exa"),1);
 assert.equal(await used(db,"retrieval:provider-month"),1001);
});
