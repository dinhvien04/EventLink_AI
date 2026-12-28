import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {fromNeon} from "../../src/server/db/neon.ts";
import {one,sql,type WorkspaceDb} from "../../src/server/db/client.ts";
import {createSequentialSearchQuota} from "../../src/server/db/search-quota.ts";
import {reserveQuota} from "../../src/server/db/session.ts";
import {configuredLimits} from "../../src/server/search/limits.ts";

const file=process.env.EVENTLINK_SEARCH_QUOTA_NEON_URL_FILE;
test("guarded isolated Neon: actual pooled runtime, atomic priority, concurrent last credits and monthly refusal",{
 skip:!file,timeout:120_000
},async t=>{
 const url=new URL(readFileSync(file!,"utf8").trim());
 // Explicit existing isolated review database + restricted runtime identity only.
 assert.equal(url.pathname,"/lead2_sprint4_p1_verify");
 assert.equal(decodeURIComponent(url.username),"eventlink_runtime_p1_verify");
 assert.ok(url.hostname.split(".")[0].endsWith("-pooler"));
 const db=fromNeon(url.toString());
 assert.deepEqual(await one(db,`SELECT current_database() AS db,current_user AS role,session_user AS login,
   (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR pg_has_role(current_user,'neon_superuser','MEMBER')) AS dangerous
   FROM pg_roles WHERE rolname=current_user`),{db:"lead2_sprint4_p1_verify",role:"eventlink_runtime_p1_verify",login:"eventlink_runtime_p1_verify",dangerous:false});
 const period="2099-07-01",day="2099-07-19",nextPeriod="2099-08-01";
 const buckets=["retrieval:provider-month","retrieval:provider-month:tavily","retrieval:provider-month:exa","retrieval:provider-day","retrieval:provider-month:refused:tavily","retrieval:provider-month:lane:automatic","retrieval:provider-month:lane:interactive"];
 const scope="bucket IN (?,?,?,?,?,?,?) AND period IN (?,?,?)";
 const params=[...buckets,period,day,nextPeriod];
 assert.equal((await db.query(sql("SELECT bucket FROM workspace_quota WHERE "+scope,...params))).rows.length,0,"fixture periods must be empty");
 t.after(async()=>{await db.query(sql("DELETE FROM workspace_quota WHERE "+scope,...params));});
 let now=day+"T00:00:00.000Z",batches=0,reads=0;
 const measured:WorkspaceDb={dialect:"postgres",query(s){reads++;return db.query(s);},batch(s){batches++;return db.batch(s);}};
 const create=()=>createSequentialSearchQuota(measured,configuredLimits({}),()=>now);
 const q=create();
 assert.deepEqual(await q.reserve("exa"),{status:"primary_not_exhausted"});
 assert.equal(await reserveQuota(db,buckets[1],1000,period,999),true);
 assert.equal(await reserveQuota(db,buckets[2],2000,period,1999),true);
 assert.equal(await reserveQuota(db,buckets[0],3000,period,2998),true);
 assert.equal(await reserveQuota(db,buckets[5],600,period,600),true);
 const before=[batches,reads];
 assert.deepEqual(await q.reserve("tavily"),{status:"reserved",period});
 assert.deepEqual([batches-before[0],reads-before[1]],[1,0]);
 const results=await Promise.all([create().reserve("exa"),create().reserve("exa"),create().reserve("tavily")]);
 assert.equal(results.filter(r=>r.status==="reserved").length,1);
 for(const [i,expected] of [[0,3000],[1,1000],[2,2000],[3,2]]) {
  const row=await one<{used:number}>(db,"SELECT used FROM workspace_quota WHERE bucket=? AND period=?",buckets[i],i===3?day:period);
  assert.equal(row?.used,expected);
 }
 now="2099-08-01T00:00:00.000Z";
 await q.markExhausted("tavily",period);
 assert.equal(await q.exhausted("tavily"),false);
 assert.deepEqual(await q.reserve("exa"),{status:"primary_not_exhausted"});
 // No network provider calls or production data; exact fixture rows removed.
});
