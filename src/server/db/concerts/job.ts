import { createHash, timingSafeEqual } from "node:crypto";
import { getWorkspaceDb, WorkspaceError, type WorkspaceDb } from "../client.ts";
import { failure, success } from "../session.ts";
import { runConcertSync, type Collector } from "./sync.ts";
import { collectionPermissionFor } from "../../concerts/collection-permission.ts";
const hash=(v:string)=>createHash("sha256").update(v).digest();
/** Same server-only bearer convention as existing watch cron. No input-driven
 * source, credentials, owner, quota or timing. Integrate B's collector first.
 */
export function createConcertCronHandler(collector:Collector,deps:{db?:()=>WorkspaceDb;env?:()=>Record<string,string|undefined>}={}){
 return async(req:Request)=>{
  try{
   const env=(deps.env??(()=>process.env))(),secret=env.CRON_SECRET;
   if(env.CONCERT_CRON_ENABLED!=="1"||!secret||secret.length<32||secret.length>512)throw new WorkspaceError("SERVICE_UNAVAILABLE","Concert cron is not enabled.",503);
   if(req.method!=="GET")throw new WorkspaceError("METHOD_NOT_ALLOWED","GET is required.",405);
   const bearer=req.headers.get("authorization");
   if(!bearer||bearer.length>1024||!timingSafeEqual(hash(bearer),hash("Bearer "+secret)))throw new WorkspaceError("UNAUTHORIZED","Invalid cron authorization.",401);
   const report=await runConcertSync((deps.db??getWorkspaceDb)(),collector,{authorizeCollection:(source,now)=>collectionPermissionFor(source,now,env.EVENTLINK_CONCERT_COLLECTION_PERMISSIONS)});
   // The platform may discard scheduled HTTP response bodies. Emit only
   // aggregate health/warning codes after the server-only bearer check, so
   // operators can monitor dead letters and backlog without exposing proof
   // payloads, source URLs, recipient IDs or credentials in runtime logs.
   const queueWarnings=report.warnings.filter(w=>w.startsWith("SMART_NOTIFICATION_"));
   if(queueWarnings.length)console.warn("EVENTLINK_NOTICE_QUEUE_HEALTH",JSON.stringify({warnings:queueWarnings,health:report.noticeQueue??null}));
   return success(report);
  }catch(e){return failure(e);}
 };
}
