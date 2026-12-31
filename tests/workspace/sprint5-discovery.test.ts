import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {discoveryPlan} from "../../src/server/auto-discovery/plan.ts";

test("eight daily shards cover 34 provinces and the ICT year rollover in a week",()=>{
 const {groups}=JSON.parse(readFileSync("docs/data/research/nationwide-research-2026-12-29/province-map.json","utf8"));
 const queries=Array.from({length:7},(_,i)=>discoveryPlan("2026-12-"+(25+i))).flat();
 assert.equal(queries.length,56);
 for(const {provinces} of groups)for(const {name} of provinces)
   assert.ok(queries.some(t=>t.query.query.includes(name)),name);
 for(const {query} of queries){
   assert.match(query.query,/12\/2026/);
   assert.match(query.query,/01\/2027/);
   assert.ok(query.query.length<240);
 }
 for(const word of ["marathon","esports","AI","Tết","miễn phí","festival","việc làm","triển lãm"])
   assert.ok(queries.some(t=>t.query.query.includes(word)),word);
});

import {verifiedAllocation} from "../../src/server/auto-discovery/retrieve.ts";
import {createSequentialSearchQuota} from "../../src/server/db/search-quota.ts";
import {configuredLimits} from "../../src/server/search/limits.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";

test("account review expires monthly, cannot raise caps or cause premature Exa fallback",async t=>{
 const now="2027-01-03T00:00:00.000Z";
 const raw=JSON.stringify({checkedAt:now,tavily:1,exa:2000});
 for(const input of [undefined,"{}",raw.replace("2027-01","2026-12"),raw.replace("01-03","01-04")])
   assert.equal(verifiedAllocation(input,"tavily",now),0);
 const db=new SqliteWorkspace();t.after(()=>db.close());
 const quota=createSequentialSearchQuota(db,configuredLimits({}),()=>now,"automatic",(name,at)=>verifiedAllocation(raw,name,at));
 assert.equal((await quota.reserve("tavily")).status,"reserved");
 await assert.rejects(quota.reserve("tavily"),{code:"QUOTA_EXCEEDED"});
 assert.equal((await quota.reserve("exa")).status,"primary_not_exhausted");
});
