/** Offline rehearsal. No DSN, registry mutation, provider calls or live apply switch. */
import {readFileSync,statSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {SqliteWorkspace} from "../tests/workspace/sqlite-adapter.ts";
import {importReviewedCatalog,type ReviewedCatalogItem} from "../src/server/db/catalog-import.ts";
import {one,sql} from "../src/server/db/client.ts";
import {isDiscoveryVisible} from "../src/lib/event-lifecycle.ts";
import {reviewVenues} from "./review-catalog-venues.ts";

const ref="https://github.com/dinhvien04/EventLink_AI/commit/35c1466f73b8ab8233d8ec029c74a62923084436";
function read(path:string){
  const f=statSync(path);
  if(!f.isFile()||f.size>2097152)throw Error("Invalid artifact.");
  return JSON.parse(readFileSync(path,"utf8"));
}
export async function loadRelease(db:SqliteWorkspace,now:string){
  db.sqlite.exec(readFileSync("migrations/neon/0009_catalog_locations.sql","utf8"));
  for(const [name,batches] of [["data/research/nationwide-research-2026-12-29",["01","02","03"]],["data/research/nationwide-research-round2",["04","05","06","07"]]] as const){
    const folder="docs/"+name+"/release/";
    for(const [id,url] of Object.entries(read(folder+"sources.json") as Record<string,string>)){
      if(await one(db,"SELECT id FROM workspace_concert_sources WHERE id=? AND url=?",id,url))continue;
      await db.query(sql("INSERT INTO workspace_concert_sources(id,url,kind,enabled,next_sync_at) VALUES(?,?,'event',0,?)",id,url,now));
    }
    for(const batch of batches){
      const payload=read(folder+"catalog-batch-"+batch+".json");
      await importReviewedCatalog(db,{...payload,reviewRef:ref},ref,now);
    }
  }
  return (await one<{n:number}>(db,"SELECT count(*) AS n FROM workspace_events"))?.n;
}

export async function checkNewEvents(db:SqliteWorkspace,manifest:{version:number;items:ReviewedCatalogItem[]},now:string){
  if(manifest?.version!==1||!Array.isArray(manifest.items)||manifest.items.length>500)throw Error("Invalid release.");
  const results=[];
  for(const [index,item] of manifest.items.entries()){
    const e=item?.event;
    const result=(status:string)=>({index,status});
    if(!e?.title?.trim()||!e.venue?.trim()||!e.city?.trim()||!e.startsAt||!Number.isFinite(Date.parse(e.startsAt))||
       e.timezone!=="Asia/Ho_Chi_Minh"||!isDiscoveryVisible(e,Date.parse(now))){
      results.push(result("INCOMPLETE_OR_EXPIRED"));continue;
    }
    if(!await one(db,"SELECT id FROM workspace_concert_sources WHERE id=? AND url=? AND enabled=0",item.sourceId,e.officialUrl??null)){
      results.push(result("SOURCE_REVIEW"));continue;
    }
    try{
      const payload={version:1,reviewRef:ref,items:[item]};
      const [row]=await importReviewedCatalog(db,payload,ref,now,"insert-only");
      if(row.status!=="imported"){results.push(result(row.status.toUpperCase()));continue;}
      const [again]=await importReviewedCatalog(db,payload,ref,now,"insert-only");
      if(again.status!=="replayed")throw Error("Replay failed.");
      results.push(result("INSERT_AND_REPLAY_OK"));
    }catch{results.push(result("CONFLICT_OR_INVALID"));}
  }
  return results;
}

async function run(){
  const [venues="docs/data/sprint5/locations.json",events,...extra]=process.argv.slice(2);
  if(extra.length)throw Error("Unexpected argument.");
  const now=new Date().toISOString(),db=new SqliteWorkspace();
  try{
    const baseline=await loadRelease(db,now);
    const candidates=events?await checkNewEvents(db,read(events),now):[];
    const points=await reviewVenues(db,read(venues),now);
    const counts:Record<string,number>={};
    for(const row of [...candidates,...points])counts[row.status]=(counts[row.status]??0)+1;
    console.log(JSON.stringify({now,baseline,liveWrites:0,counts,candidates,points},null,2));
    if(candidates.some(r=>!["INSERT_AND_REPLAY_OK","REPLAYED"].includes(r.status))||
      points.some(r=>r.status!=="ELIGIBLE"))process.exitCode=2;
  }finally{db.close();}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  run().catch(()=>{console.error("Offline validation failed. Check artifact, time and release registry.");process.exitCode=1;});
