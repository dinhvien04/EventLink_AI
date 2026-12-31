import {test} from "node:test";
import assert from "node:assert/strict";
import {dryRunDiscovery} from "../../scripts/dry-run-discovery.ts";

test("offline queue shares calls, caches hits, retries only failed shard and reports terminal job",async t=>{
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("offline");});
  const r=await dryRunDiscovery();
  assert.equal(network.mock.callCount(),0);
  assert.deepEqual(r.concurrent,{tavily:1,exa:0,reads:1});
  assert.deepEqual(r.calls,{tavily:11,exa:0,reads:2});
  assert.equal(r.replayClaimed,0);
  assert.equal(r.pending.length,1);
  assert.equal(r.pending[0].decision,"PENDING");
  assert.equal(r.catalogRows,0);
  assert.deepEqual(r.runs.map(x=>x.retry),[1,1,1,0]);
  assert.equal(r.deadLetters[0].attempts,4);
  assert.ok(r.warnings.includes("DISCOVERY_DEAD_LETTER"));
});
test("two self-declared concert dates on one URL both survive for human review",async()=>{
  const r=await dryRunDiscovery(true);
  assert.equal(r.observations,2);
  assert.equal(r.pending.length,2);
  assert.ok(r.pending.every(x=>x.reason==="CONFLICT" && x.decision==="PENDING" && x.confidence==="REVIEW_REQUIRED"));
  assert.equal(r.catalogRows,0);
});
