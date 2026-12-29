import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {CATALOG_PRODUCTION_TARGET,validateProductionCatalogImport} from "../../src/server/db/catalog-activation.ts";
const now="2026-12-28T16:00:00.000Z",sourceUrl="https://organizer.fixture.example.org/event";
const payload=Buffer.from(JSON.stringify({version:1,items:[{sourceId:"fixture",event:{officialUrl:sourceUrl,evidence:[{url:sourceUrl}],offers:[{bookingUrl:sourceUrl}]}}]}));
const approval=()=>({version:1,action:"production_catalog_manual_import",target:{...CATALOG_PRODUCTION_TARGET},ownerApprovalRef:"fixture only, no real approval",
 approvedAt:"2026-12-28T15:59:00.000Z",expiresAt:"2026-12-28T17:00:00.000Z",payloadSha256:createHash("sha256").update(payload).digest("hex"),
 reviewRef:"https://github.com/dinhvien04/EventLink_AI/commit/"+"a".repeat(40),
 sources:[{sourceId:"fixture",sourceUrl,scope:"manual_store_display",permissionRef:"fixture only",expiresAt:"2026-12-28T17:00:00.000Z"}]});
const dsn="postgresql://neondb_owner:DELIBERATE_INVALID_TEST_PASSWORD@"+CATALOG_PRODUCTION_TARGET.endpoint+"/neondb?sslmode=require&channel_binding=require";
test("production catalog guard binds detached payload, target, manual rights, and approval expiry; no I/O",()=>{
 const a=approval(),m=validateProductionCatalogImport(payload,a,dsn,now);
 assert.equal(m.reviewRef,a.reviewRef);assert.equal(m.items.length,1);
 for(const bad of [dsn.replace("/neondb?","/test?"),dsn.replace(CATALOG_PRODUCTION_TARGET.endpoint,"ep-other.neon.tech"),dsn.replace("sslmode=require","sslmode=disable"),dsn+"&host=ep-other.neon.tech",dsn.replace("neondb_owner","eventlink_runtime")])
  assert.throws(()=>validateProductionCatalogImport(payload,a,bad,now));
 assert.throws(()=>validateProductionCatalogImport(Buffer.concat([payload,Buffer.from(" ")]),a,dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,target:{...a.target,branchId:"other"}},dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,expiresAt:now},dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,sources:[]},dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,sources:[{...a.sources[0],scope:"scheduled_read_store_display"}]},dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,sources:[{...a.sources[0],sourceUrl:"https://organizer.fixture.example.org/other"}]},dsn,now));
 assert.throws(()=>validateProductionCatalogImport(payload,{...a,sources:[{...a.sources[0],expiresAt:now}]},dsn,now));
});

test("production guard rejects evidence and booking URLs outside the exact approved event URL",()=>{
 const other="https://organizer.fixture.example.org/other";
 for(const [evidence,offers] of [
  [[{url:sourceUrl},{url:other}],[{bookingUrl:sourceUrl}]],
  [[{url:sourceUrl}],[{bookingUrl:other}]],
  [undefined,[]],
  [[{url:sourceUrl}],undefined],
 ]){
  const bad=Buffer.from(JSON.stringify({version:1,items:[{sourceId:"fixture",event:{officialUrl:sourceUrl,evidence,offers}}]}));
  assert.throws(()=>validateProductionCatalogImport(bad,{...approval(),payloadSha256:createHash("sha256").update(bad).digest("hex")},dsn,now));
 }
 const permitted=Buffer.from(JSON.stringify({version:1,items:[{sourceId:"fixture",event:{officialUrl:sourceUrl,evidence:[{url:sourceUrl}],offers:[{bookingUrl:null}]}}]}));
 assert.equal(validateProductionCatalogImport(permitted,{...approval(),payloadSha256:createHash("sha256").update(permitted).digest("hex")},dsn,now).items.length,1);
});
