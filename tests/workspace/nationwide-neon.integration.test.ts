import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fromNeon} from "../../src/server/db/neon.ts";
import {one} from "../../src/server/db/client.ts";
import {persistCatalogEvent} from "../../src/server/db/catalog.ts";
import {createEventControllers} from "../../src/server/events/controller.ts";
import {EventService} from "../../src/server/events/service.ts";
import {configuredTrust} from "../../src/server/events/extraction.ts";
import {runAutoDiscovery} from "../../src/server/auto-discovery/job.ts";
import {createAutoRetriever} from "../../src/server/auto-discovery/retrieve.ts";
import {createDiscoveryStore} from "../../src/server/db/discovery/store.ts";
import {fixtureEvent,fixturePage,official} from "../events/fixtures.ts";

// Operator-only, fresh isolated review database. Factual manual test observation,
// not consent for scheduled collection or a live inventory/price claim.
const urlFile=process.env.EVENTLINK_NATIONWIDE_NEON_URL_FILE;
test("isolated Neon restricted role: verified real event offline search and scheduled synthetic discovery",{skip:!urlFile,timeout:180_000},async()=>{
 const db=fromNeon(readFileSync(urlFile!,"utf8").trim());
 const identity=await one<{db:string;role:string;can_delete:boolean;can_create:boolean}>(db,"SELECT current_database() AS db,current_user AS role,has_table_privilege(current_user,'workspace_event_discovery_jobs','DELETE') AS can_delete,has_schema_privilege(current_user,'public','CREATE') AS can_create");
 assert.equal(identity?.db,"eventlink_integrated_verify_20261228");
 assert.equal(identity?.role,"eventlink_runtime_p1_verify");
 assert.equal(identity?.can_delete,false);assert.equal(identity?.can_create,false);
 assert.equal((await one<{marker:string}>(db,"SELECT marker FROM workspace_nationwide_test_guard LIMIT 1"))?.marker,"integrated-review-only");
 const now="2026-12-28T16:00:00.000Z",source="https://vietnamexpo.com.vn/en/general-information/";
 const event={id:"event_manual_vietnam_expo_2027",title:"Vietnam Expo 2027",category:"exhibition",organizer:"VINEXAD",startsAt:"2027-05-13T02:00:00.000Z",endsAt:"2027-05-15T08:00:00.000Z",timezone:"Asia/Ho_Chi_Minh",venue:"Vietnam Exposition Center",city:"Hà Nội",country:"VN",officialUrl:source,offers:[],accessibility:{status:"unknown",details:null,evidenceIds:[]},evidence:[{id:"manual_expo_identity",url:source,title:"Vietnam Expo 2027 – General information",sourceType:"official_organizer",retrievedAt:now,claim:"event_identity",excerpt:null,limitations:"Manually checked organizer page for isolated review on 2026-12-28; ticket status unknown; recurring collection rights not established."}]};
 await persistCatalogEvent(db,event,now);
 let calls=0;
 const offline=new EventService({providers:[{name:"tavily",async search(){calls++;throw Error("offline fixture");}},{name:"exa",async search(){calls++;throw Error("offline fixture");}}],reader:async()=>{assert.fail("unexpected source read");},now:()=>Date.parse(now)});
 const before=await one<{n:number}>(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota WHERE bucket LIKE 'retrieval:provider%'");
 const api=createEventControllers({db:()=>db,service:offline,clock:()=>now,catalogFirst:true,catalogTrust:configuredTrust({EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"vietnamexpo.com.vn"})});
 const res=await api.search(new Request("https://fixture.example.org/api/events/search",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({locale:"vi",city:"Ha Noi",keyword:"Vietnam Expo",categories:["exhibition"]})}));
 assert.equal(res.status,200);const data=(await res.json()).data;
 assert.equal(data.events[0].id,event.id);assert.equal(data.events[0].offers.length,0);assert.equal(calls,0);
 assert.deepEqual(await one(db,"SELECT COALESCE(SUM(used),0) n FROM workspace_quota WHERE bucket LIKE 'retrieval:provider%'"),before);
 // Synthetic source only, fixed date separate from real observation: exercises PG claim,
 // quota, serializer, catalog fence and ack under the actual login role.
 const expiry="2027-03-01T00:00:00.000Z",env={EVENTLINK_OFFICIAL_ORGANIZER_HOSTS:"organizer.fixture.example.org",
 EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS:JSON.stringify([{provider:"tavily",permissionRef:"fixture-only",scope:"scheduled_search",expiresAt:expiry}]),
 EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS:JSON.stringify([{origin:new URL(official).origin,pathPrefix:"/event/",allowQuery:false,permissionRef:"fixture-only",scope:"scheduled_read_store_display",expiresAt:expiry}])};
 const at="2026-12-29T02:00:00.000Z",clock=()=>at;
 const retriever=createAutoRetriever(db,env,clock,{providers:[{name:"tavily",async search(){return [{url:official+"/detail",title:"Synthetic fixture",snippet:"",provider:"tavily",retrievedAt:at}];}}],reader:async(url,budget)=>{budget.useRead();return fixturePage(fixtureEvent(),url,at);}});
 const store=createDiscoveryStore(db,env);
 const report=await runAutoDiscovery(store,retriever,clock);
 assert.equal(report.claimed,8,JSON.stringify(report));assert.equal(report.health?.pending,0,JSON.stringify(report));
 assert.equal((await runAutoDiscovery(store,retriever,clock)).claimed,0);
});
