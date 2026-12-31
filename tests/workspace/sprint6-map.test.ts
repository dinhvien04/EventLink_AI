import {mapPage,mapParams} from "../../src/server/db/catalog-map.ts";
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {POST} from "../../src/app/api/catalog/map/route.ts";
import {configureWorkspaceDb} from "../../src/server/db/client.ts";
import {PostgresOperationError} from "../../src/server/db/neon.ts";
import {SqliteWorkspace} from "./sqlite-adapter.ts";

const box=[101,6,118,24];
function request(data:unknown={bbox:box}){
  return POST(new Request("https://example.org/api/catalog/map",{
    method:"POST",headers:{origin:"https://example.org","content-type":"application/json"},body:JSON.stringify(data)
  }));
}

test("map logs a fixed stage only and distinguishes missing configuration, schema, rights and empty data",async t=>{
  const env=process.env,db=new SqliteWorkspace();
  t.after(()=>{process.env=env;db.close();});
  process.env={NODE_ENV:"test",WORKSPACE_DB_PROVIDER:"neon"};
  const log=t.mock.method(console,"error",()=>{});
  async function unavailable(reason:string){
    const res=await request({near:{latitude:21.123456,longitude:105.654321,radiusKm:5}});
    assert.equal(res.status,503);
    assert.equal(res.headers.get("cache-control"),"no-store");
    assert.deepEqual(await res.json(),{ok:false,error:{code:"SERVICE_UNAVAILABLE",message:"Map unavailable."}});
    const args=log.mock.calls.at(-1)?.arguments;
    assert.equal(args?.[1]?.reason,reason);
    assert.doesNotMatch(JSON.stringify(args),/21\.123456|105\.654321|SECRET|42P01|42501/);
  }
  await unavailable("catalog_disabled");
  process.env.EVENTLINK_CATALOG_DB_FIRST_ENABLED="1";
  await unavailable("map_disabled");
  process.env.EVENTLINK_CATALOG_MAP_ENABLED="1";
  await unavailable("database_config");
  for(const [code,reason] of [["42P01","database_schema"],["42501","database_permissions"],["57014","database_cancelled"]]){
    configureWorkspaceDb({query:async()=>{throw new PostgresOperationError(code);},batch:async()=>[]});
    await unavailable(reason);
  }
  configureWorkspaceDb(db);
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
  const empty=await request();
  assert.equal(empty.status,200);
  assert.deepEqual((await empty.json()).data.events,[]);
  for(const body of [{bbox:[0,0,0,10]},{bbox:[-181,0,2,9]},{bbox:box,limit:21},{bbox:box,cursor:"a"}])
    assert.equal((await request(body)).status,400);
});

test("concurrent map reads are bounded before SQL and capacity is released",async t=>{
  const env=process.env;
  t.after(()=>{process.env=env;});
  process.env={NODE_ENV:"test",EVENTLINK_CATALOG_DB_FIRST_ENABLED:"1",EVENTLINK_CATALOG_MAP_ENABLED:"1"};
  const waiting=Promise.withResolvers<void>(),started=Promise.withResolvers<void>();
  let count=0;
  configureWorkspaceDb({query:async()=>{if(++count===8)started.resolve();await waiting.promise;return {changes:0,rows:[]};},batch:async()=>[]});
  const busy=Array.from({length:8},()=>request());
  await started.promise;
  try{
    const res=await request();
    assert.equal(res.status,429);
    assert.equal(res.headers.get("retry-after"),"2");
    assert.equal(count,8);
  }finally{waiting.resolve();}
  assert.ok((await Promise.all(busy)).every(r=>r.status===200));
  assert.equal((await request()).status,200);
});

test("a marker on an inclusive six-decimal boundary is retained without rounding adjacent bounds",async t=>{
  const db=new SqliteWorkspace();
  t.after(()=>db.close());
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
  const spy=t.mock.method(db,"query");
  for(const [south,expected] of [[16.000001,16000001],[16.0000011,16000002]]){
    const {map}=mapParams({bbox:[105,south,106,17]});
    await mapPage(db,map,"1=1",[],new Date().toISOString(),1);
    assert.equal(spy.mock.calls.at(-1)?.arguments[0].params?.[0],expected);
  }
});
