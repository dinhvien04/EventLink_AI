import assert from "node:assert/strict";
import { test } from "node:test";
import { configureWorkspaceDb,one } from "../../src/server/db/client.ts";
import { persistCatalogEvent } from "../../src/server/db/catalog.ts";
import { GET as getWatch, POST as postWatch, DELETE as delWatch } from "../../src/app/api/watchlist/route.ts";
import { GET as getImpact, POST as postImpact, PATCH as patchImpact, DELETE as delImpact } from "../../src/app/api/impact/route.ts";
import { DELETE as erase } from "../../src/app/api/impact/workspace/route.ts";
import { POST as planner } from "../../src/app/api/planner/route.ts";
import { proposeTicketMonitor } from "../../src/server/watchlist/tools.ts";
import { executePlannerTool } from "../../src/server/planner/tools.ts";
import { workspaceToolDefinitions,executeWorkspaceTool } from "../../src/server/db/tools.ts";
import { executeImpactTool } from "../../src/server/impact/tools.ts";
import { SqliteWorkspace } from "./sqlite-adapter.ts";
import { eventFixture } from "./fixtures.ts";
const base="https://eventlink.example.test";
function req(path:string,method="GET",body?:unknown,cookie?:string,origin=base){
 const headers=new Headers({origin});
 if(cookie)headers.set("cookie",cookie);
 if(body!==undefined)headers.set("content-type","application/json");
 return new Request(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
}
const measurement={currency:"VND",baseline:{label:"Expected",cost:100000,minutes:60},comparison:{label:"Actual",cost:90000,minutes:50},basis:"user_recorded"};
test("HTTP contract: true cookie isolation, same-origin writes, consent, ownership and deletion",async()=>{
 const db=new SqliteWorkspace();configureWorkspaceDb(db);
 try{
  const now=new Date().toISOString();
  const event=eventFixture({at:now});event.startsAt=new Date(Date.now()+2*86400000).toISOString();
  event.endsAt=new Date(Date.now()+2.1*86400000).toISOString();
  await persistCatalogEvent(db,event,now);
  const first=await getWatch(req("/api/watchlist"));assert.equal(first.status,200);
  const setCookie=first.headers.get("set-cookie")!;assert.match(setCookie,/HttpOnly/);assert.match(setCookie,/Secure/);assert.match(setCookie,/SameSite=Lax/);
  const a=setCookie.split(";")[0];
  const second=await getWatch(req("/api/watchlist"));const b=second.headers.get("set-cookie")!.split(";")[0];assert.notEqual(a,b);
  const forbidden=await postWatch(req("/api/watchlist","POST",{eventId:event.id,consent:true},a,"https://attacker.example.test"));assert.equal(forbidden.status,403);
  const noConsent=await postWatch(req("/api/watchlist","POST",{eventId:event.id},a));assert.equal(noConsent.status,403);
  const add=await postWatch(req("/api/watchlist","POST",{eventId:event.id,consent:true,ownerId:"other"},a));assert.equal(add.status,201);
  const watch=(await add.json()).data.watch;assert.equal(watch.eventId,event.id);assert.ok(watch.eventTitle);
  const listB=await getWatch(req("/api/watchlist","GET",undefined,b));assert.deepEqual((await listB.json()).data.watches,[]);
  const removeB=await delWatch(req("/api/watchlist?id="+watch.id,"DELETE",undefined,b));assert.equal(removeB.status,404);
  const recordRes=await postImpact(req("/api/impact","POST",measurement,a));assert.equal(recordRes.status,201);
  const record=(await recordRes.json()).data.record;
  assert.equal(record.costDifference,10000);
  assert.equal((await delImpact(req("/api/impact?id="+record.id,"DELETE",undefined,b))).status,404);
  assert.equal((await patchImpact(req("/api/impact?id="+record.id,"PATCH",measurement,b))).status,404);
  assert.equal((await patchImpact(req("/api/impact?id="+record.id,"PATCH",{...measurement,comparison:{label:"Corrected",cost:120000,minutes:70}},a))).status,200);
  assert.equal((await (await getImpact(req("/api/impact","GET",undefined,a))).json()).data.records[0].costDifference,-20000);
  const invalidJson=new Request(base+"/api/impact",{method:"POST",headers:{"content-type":"application/json",cookie:a},body:"{"});
  assert.equal((await postImpact(invalidJson)).status,400);
  assert.equal((await postImpact(req("/api/impact","POST",{...measurement,huge:"x".repeat(28000)},a))).status,413);
  const missingConsent=await erase(req("/api/impact/workspace","DELETE",{},a));assert.equal(missingConsent.status,403);
  const erased=await erase(req("/api/impact/workspace","DELETE",{consent:true},a));assert.equal(erased.status,200);assert.match(erased.headers.get("set-cookie")!,/Max-Age=0/);
  const after=await getWatch(req("/api/watchlist","GET",undefined,a));assert.deepEqual((await after.json()).data.watches,[]);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_impact"))?.n,0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_watches"))?.n,0);
  const dbTokens=await one<{id:string}>(db,"SELECT id FROM workspace_sessions LIMIT 1");
  assert.notEqual(dbTokens?.id,b.split("=")[1]);
 }finally{db.close();}
});
test("stateless planner HTTP and AI tools do not persist model suggestions",async()=>{
 const db=new SqliteWorkspace();try{
  await persistCatalogEvent(db,eventFixture({at:new Date().toISOString()}),new Date().toISOString());
  const input={currency:"VND",budget:100000,travelMode:"walking",travelMinutes:30,costs:[{label:"Ticket",amount:0,basis:"user_recorded"},{label:"Travel",amount:0,basis:"user_recorded"}]};
  const response=await planner(req("/api/planner","POST",input));assert.equal(response.status,200);
  const normalizedHost=new Request("https://localhost/api/planner",{method:"POST",headers:{"content-type":"application/json",host:"eventlink.example.test",origin:base},body:JSON.stringify(input)});
  assert.equal((await planner(normalizedHost)).status,200);
  const spoofedForwardedHost=new Request("https://localhost/api/planner",{method:"POST",headers:{"content-type":"application/json",host:"eventlink.example.test","x-forwarded-host":"attacker.example.test",origin:"https://attacker.example.test"},body:JSON.stringify(input)});
  assert.equal((await planner(spoofedForwardedHost)).status,403);
  assert.equal((await response.json()).data.total,0);
  const calculation=await executePlannerTool("calculate_budget",input);
  assert.equal(calculation.remainingBudget,100000);
  const comparison=executeImpactTool(measurement);assert.equal(comparison.costDifference,10000);
  assert.ok(workspaceToolDefinitions.some(t=>t.function.name==="compare_resource_impact"));
  const toolResult=await executeWorkspaceTool("calculate_budget",JSON.stringify(input)) as {total:number};assert.equal(toolResult.total,0);
  await assert.rejects(executeWorkspaceTool("get_watchlist",{ownerId:"other"},{db}),/Unexpected tool argument/);
  await assert.rejects(executeWorkspaceTool("monitor_ticket_release",{eventId:"event-fixture",consent:true},{db}),/Unexpected tool argument/);
  await assert.rejects(executeWorkspaceTool("get_watchlist",{}, {db}),/Authorized session/);
  const proposed=await proposeTicketMonitor(db,{eventId:"event-fixture",consent:true});assert.equal(proposed.created,false);assert.equal(proposed.requiresConsent,true);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_watches"))?.n,0);
  assert.equal((await one<{n:number}>(db,"SELECT COUNT(*) n FROM workspace_impact"))?.n,0);
 }finally{db.close();}
});
