import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createAssistantController } from "../../src/server/ai/controller.ts";
import { createIntegratedToolRuntime, integratedToolDefinitions } from "../../src/server/db/integration.ts";
import { classify } from "../../src/server/ai/reliability/diagnostics.ts";
import { WorkspaceError } from "../../src/server/db/client.ts";
import { RetrievalError } from "../../src/server/search/types.ts";
import { EventService } from "../../src/server/events/service.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import type { ModelCall } from "../../src/server/ai/workers-ai.ts";

const secret="DO_NOT_LOG_THIS";
const request=(message="Private "+secret)=>new Request("https://fixture.example.org/api/assistant",{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+secret,cookie:"key="+secret},
  body:JSON.stringify({message,history:[]}),
});
const call=(name:string,args:string,id="one"):ModelCall=>({id,type:"function",function:{name,arguments:args}});
function setup(t:TestContext) {
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  const warn=t.mock.method(console,"warn",()=>{});
  const service=new EventService({providers:[],reader:async()=>{throw Error(secret);}});
  async function ask(calls:ModelCall[],message?:string){
    let rounds=0;
    const post=createAssistantController(()=>db,()=>async()=>({calls:rounds++?[]:calls}),service);
    const response=await post(request(message));
    assert.equal(response.status,200);
    const data=(await response.json()).data;
    const logs=warn.mock.calls.map(x=>x.arguments[1]);
    assert.doesNotMatch(JSON.stringify({logs,data}),/DO_NOT_LOG_THIS/);
    return {logs,data,rounds};
  }
  return {db,service,ask};
}

test("registry matches every supported tool and contains no duplicate",()=>{
  assert.deepEqual(integratedToolDefinitions.map(d=>d.function.name).sort(),[
    "calculate_budget","check_ticket_availability","compare_resource_impact","compare_tickets",
    "find_official_source","get_watchlist","monitor_ticket_release","plan_event_trip",
    "read_webpage","search_concert_catalog","search_events",
  ]);
});

for (const [name,args,label] of [
  ["search_events","{","broken JSON"],
  ["search_events",'{"categories":"[123]"}',"invalid serialized categories"],
  ["search_events",'{"maxBudget":-10}',"negative price"],
  ["search_events",'{"dateFrom":"2027-02-31"}',"bad civil date"],
  ["search_concert_catalog",'{"unknown":null}',"extra key"],
  ["search_concert_catalog",'{"city":3}',"bad city"],
  ["read_webpage","{}","missing url"],
  ["compare_tickets",'{"tickets":[]}',"empty comparison"],
  ["check_ticket_availability","{}","missing reference"],
  ["find_official_source",'{"eventName":false}',"type mismatch"],
  ["plan_event_trip",'{"costs":[{"amount":900}]}',"invented amount"],
  ["calculate_budget","{}","missing costs"],
  ["compare_resource_impact","null","missing comparison"],
]) test(name+" rejects "+label+" without a spurious 503",async t=>{
  const {data,logs}=await setup(t).ask([call(name,args)]);
  assert.equal(data.toolTrace[0].detail,"INVALID_ARGUMENTS");
  assert.match(data.answer,/thông tin/);
  assert.equal(logs.length,1);
  const [info]=logs;
  assert.equal(info.tool,name);
  assert.equal(info.stage,"tool");
  assert.equal(info.status,400);
  assert.equal(info.errorCode,"INVALID_ARGUMENTS");
  assert.equal(info.fallbackUsed,false);
  assert.ok(Number.isInteger(info.durationMs) && info.durationMs>=0);
});

const watchTool = "monitor_ticket_release";
const eventId = "event-fixture";

test("explicit ticket watch request rejects forged consent before proposing an action", async t => {
  const {db,ask}=setup(t);
  const {data,logs}=await ask(
    [call(watchTool,JSON.stringify({eventId,consent:true}))],
    "Hãy theo dõi vé concert này và thông báo cho mình khi mở bán.",
  );
  assert.deepEqual(data.toolTrace,[{name:watchTool,status:"failed",detail:"INVALID_ARGUMENTS"}]);
  assert.match(data.answer,/thông tin/);
  assert.equal(logs.length,1);
  assert.deepEqual(logs[0],{stage:"tool",tool:watchTool,status:400,errorCode:"INVALID_ARGUMENTS",
    durationMs:logs[0].durationMs,fallbackUsed:false});
  assert.ok(Number.isInteger(logs[0].durationMs) && logs[0].durationMs>=0);
  assert.deepEqual(data.suggestedActions,[]);
  assert.equal(db.sqlite.prepare("SELECT 1 FROM workspace_watches LIMIT 1").get(),undefined);
});

test("a search without watch intent skips even a well-formed monitoring call", async t => {
  const {db,ask}=setup(t);
  const {data,logs}=await ask([call(watchTool,JSON.stringify({eventId}))],"Tìm concert");
  assert.deepEqual(data.toolTrace,[{name:"unknown_tool",status:"skipped",detail:"TOOL_NOT_ALLOWED"}]);
  assert.equal(logs.length,1);
  assert.deepEqual(logs[0],{stage:"tool",tool:"unknown_tool",status:403,errorCode:"TOOL_NOT_ALLOWED",
    durationMs:logs[0].durationMs,fallbackUsed:false});
  assert.ok(Number.isInteger(logs[0].durationMs) && logs[0].durationMs>=0);
  assert.deepEqual(data.suggestedActions,[]);
  assert.equal(db.sqlite.prepare("SELECT 1 FROM workspace_watches LIMIT 1").get(),undefined);
});

for(const name of ["search_event","get_watchlist","private_"+secret]) test("denies model tool "+name,async t=>{
  const {data,logs}=await setup(t).ask([call(name,"{}")]);
  assert.equal(data.toolTrace[0].name,"unknown_tool");
  assert.equal(logs[0].tool,"unknown_tool");
  assert.equal(logs[0].errorCode,"TOOL_NOT_ALLOWED");
  assert.equal(logs[0].status,403);
});

test("first-turn greeting requires neither inference nor database",async()=>{
  const fail=()=>{throw Error(secret);};
  const res=await createAssistantController(fail,fail)(request("Chào bạn, bạn có thể giúp gì cho mình?"));
  const {data}=await res.json();
  assert.match(data.answer,/Chào bạn/);
  assert.deepEqual(data.toolTrace,[]);
  assert.equal(res.headers.get("set-cookie"),null);
});
test("database initialization failure is sanitized and distinguished from a tool error",async t=>{
  const warn=t.mock.method(console,"warn",()=>{});
  const res=await createAssistantController(()=>{throw Error(secret);},()=>async()=>({calls:[]}))(request());
  assert.equal(res.status,503);
  const log=warn.mock.calls[0].arguments[1];
  assert.equal(log.stage,"database");
  assert.equal(log.errorCode,"DATABASE_UNAVAILABLE");
  assert.doesNotMatch(JSON.stringify(log)+await res.text(),/DO_NOT_LOG_THIS/);
});
test("unguarded unknown name fails closed at integration even without model allowlist",async()=>{
  await assert.rejects(createIntegratedToolRuntime({db:null}).execute("not_a_tool",{}),{code:"TOOL_NOT_ALLOWED"});
});
test("no DB cannot silently skip durable search quota",async()=>{
  await assert.rejects(createIntegratedToolRuntime({db:null}).execute("search_events",{}),{code:"WORKSPACE_UNAVAILABLE"});
});
test("already aborted signal cannot start tool calls",async()=>{
  const runtime=createIntegratedToolRuntime({db:null,signal:AbortSignal.abort()});
  await assert.rejects(runtime.execute("calculate_budget",{}),{code:"TIMEOUT"});
});
test("duplicate calls in the same turn share failed retrieval, preserving reason",async t=>{
  const {ask,service}=setup(t);
  const spy=t.mock.method(service,"searchEvents",async()=>{throw new RetrievalError("TIMEOUT");});
  const {data,rounds}=await ask([call("search_events",'{"city":"Huế"}'),call("search_events",'{"city":"Huế","locale":"vi"}',"two")]);
  assert.equal(spy.mock.callCount(),1);
  assert.ok(data.warnings.includes("TIMEOUT"));
  assert.equal(rounds,2);
});
test("partial failure keeps successful calculator report and labels failed tool",async t=>{
  const db=new SqliteWorkspace();t.after(()=>db.close());
  let round=0;
  const post=createAssistantController(()=>db,()=>async()=>({calls:round++?[]:[
    call("calculate_budget",JSON.stringify({currency:"VND",budget:100000,travelMode:"walking",travelMinutes:0,
      costs:[{label:"Travel",amount:20000,basis:"estimated"}]})),
    call("read_webpage","{}","two")]}));
  const {data}=await (await post(request("100000 0 20000"))).json();
  assert.match(data.answer,/20000/);
  assert.equal(data.toolTrace[1].detail,"INVALID_ARGUMENTS");
});
test("unknown exceptions never use arbitrary message text or status",()=>{
  assert.equal(classify(Object.assign(Error(secret),{status:403,code:secret})),"TOOL_UNAVAILABLE");
  assert.equal(classify(new WorkspaceError("QUOTA_EXCEEDED",secret,429)),"RATE_LIMITED");
  assert.equal(classify(new DOMException(secret,"AbortError")),"TIMEOUT");
});
