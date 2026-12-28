import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAssistant, runAssistant } from "../../src/server/ai/assistant.ts";
import { createWorkersAi, modelConfig, parseModelTurn, type Model, type ModelCall } from "../../src/server/ai/workers-ai.ts";
import { createAssistantController } from "../../src/server/ai/controller.ts";
import { SqliteWorkspace } from "../workspace/sqlite-adapter.ts";
import { eventFixture } from "../workspace/fixtures.ts";
import { one } from "../../src/server/db/client.ts";

const call = (name: string, args = "{}", id = "a"): ModelCall => ({id, type:"function", function:{name, arguments:args}});
const signal = () => new AbortController().signal;
const input = parseAssistant({message:"Tìm workshop tại Hà Nội",history:[],locale:"vi"});
const config = {account:"0".repeat(32), token:"synthetic-test-secret", model:"@cf/test/model"};

test("strict request validation, user-only roles, bounded history, typed filters", () => {
  assert.throws(() => parseAssistant({message:"x",history:[{role:"system",content:"x"}]}));
  assert.throws(() => parseAssistant({message:"x",history:[],ownerId:"fake"}));
  assert.throws(() => parseAssistant({message:"x",history:[],constraints:{city:"x",freeOnly:1}}));
  assert.throws(() => parseAssistant({message:"x".repeat(2001),history:[]}));
  assert.equal(input.locale,"vi");
});

test("opt-in configuration requires native Workers AI model, never accepts arbitrary provider", () => {
  assert.throws(() => modelConfig({}));
  assert.throws(() => modelConfig({EVENTLINK_AI_ENABLED:"1",CLOUDFLARE_ACCOUNT_ID:config.account,CLOUDFLARE_AI_API_TOKEN:config.token,EVENTLINK_AI_MODEL:"openai/gpt"}));
  assert.deepEqual(modelConfig({EVENTLINK_AI_ENABLED:"1",CLOUDFLARE_ACCOUNT_ID:config.account,CLOUDFLARE_AI_API_TOKEN:config.token,EVENTLINK_AI_MODEL:config.model}), config);
});

test("Cloudflare OpenAI transport uses fixed endpoint, bounded output, no raw error leakage", async () => {
  const model = createWorkersAi(config, async (url,init) => {
    assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/" + config.account + "/ai/v1/chat/completions");
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer "+config.token);
    assert.equal(init?.redirect,"error");
    const request = JSON.parse(String(init?.body));
    assert.equal(request.max_tokens,512);
    return Response.json({choices:[{finish_reason:"tool_calls",message:{role:"assistant",tool_calls:[call("search_events")]}}]});
  });
  assert.equal((await model([],[],signal())).calls[0].function.name,"search_events");
  const unavailable = createWorkersAi(config, async () => new Response(config.token,{status:500}));
  await assert.rejects(unavailable([],[],signal()), e => e instanceof Error && !e.message.includes(config.token));
  assert.throws(() => parseModelTurn({choices:[{message:{role:"assistant",tool_calls:[call("x"),call("x")]}}]}));
});

test("only tool results reach public response, no invented model events, private tool never executed", async () => {
  const event = eventFixture();
  const executed: string[] = [];
  const tools = { definitions:["search_events","get_watchlist"].map(name=>({function:{name}})),
    async execute(name:string){executed.push(name);return {events:[event],evidence:event.evidence,warnings:[],persistedEventIds:[event.id,"never-returned"]};}};
  let rounds = 0, reservations = 0;
  const model: Model = async (messages, definitions) => {
    assert.ok(!JSON.stringify(definitions).includes("get_watchlist"));
    if(rounds++) { assert.ok(JSON.stringify(messages).includes(event.id)); return {calls:[]}; }
    return {calls:[call("search_events","{}","search"),call("get_watchlist","{}","private")]};
  };
  const result = await runAssistant(input, tools, model, async()=>{reservations++;}, signal());
  assert.deepEqual(executed,["search_events"]);
  assert.equal(reservations,2);
  assert.deepEqual(result.events,[event]);
  assert.deepEqual(result.persistedEventIds,[event.id]);
  assert.equal(result.toolTrace[1].status,"skipped");
  assert.equal(result.evidence.length,1);
  assert.match(result.answer,/Tìm thấy 1/);
});

test("model cannot invent calculator inputs or execute a write tool", async () => {
  let executed = 0;
  const result = await runAssistant(input,{definitions:[{function:{name:"calculate_budget"}}],async execute(){executed++;return {};}},
   async()=>({calls:[call("calculate_budget",'{"budget":900000,"costs":[]}'),call("create_watch","{}","b")]}),async()=>{},signal());
  assert.equal(executed,0);
  assert.equal(result.events.length,0);
  assert.ok(result.warnings.includes("TOOL_UNAVAILABLE_OR_INVALID"));
});

test("controller authenticates session, enforces shared quota and forwards cookie; failure is safe", async () => {
  const db = new SqliteWorkspace();
  let invocations = 0;
  try {
    const post = createAssistantController(()=>db,()=>async()=>{invocations++;return {calls:[]};});
    const request = (cookie?:string, origin?:string) => new Request("https://example.test/api/assistant",{method:"POST",
      headers:{"content-type":"application/json",...(cookie?{cookie}:{}),...(origin?{origin}:{})},body:JSON.stringify(input)});
    const forbidden = await post(request(undefined,"https://other.test"));
    assert.equal(forbidden.status,403);
    assert.equal(invocations,0);
    const response = await post(request());
    assert.equal(response.status,200);
    const cookie = response.headers.get("set-cookie")!;
    assert.match(cookie,/__Host-eventlink_workspace=/);
    assert.match(cookie,/HttpOnly/);
    assert.equal((await response.json()).data.events.length,0);
    for(let i=0;i<5;i++) assert.equal((await post(request(cookie.split(";")[0]))).status,200);
    assert.equal((await post(request(cookie.split(";")[0]))).status,429);
    assert.equal(invocations,6);
    assert.ok(await one(db,"SELECT id FROM workspace_sessions"));
  } finally {db.close();}
});

test("aborted request releases await promptly and never starts a subsequent model call", async () => {
  const controller = new AbortController();
  let modelCalls = 0, toolCalls = 0;
  const result = await runAssistant(input,{definitions:[{function:{name:"search_events"}}],async execute(){
    toolCalls++; controller.abort(); return new Promise(()=>{});
  }},async()=>{modelCalls++;return {calls:[call("search_events")]};},async()=>{},controller.signal);
  assert.equal(modelCalls,1);
  assert.equal(toolCalls,1);
  assert.ok(result.warnings.includes("ASSISTANT_DEADLINE_REACHED"));
  assert.equal(result.events.length,0);
});
