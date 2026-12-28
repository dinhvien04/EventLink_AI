import { timingSafeEqual,createHash } from "node:crypto";
import { eventService,type EventService } from "../events/service.ts";
import { createWorkspaceEventGateway } from "../db/event-gateway.ts";
import { getWorkspaceDb,type WorkspaceDb,WorkspaceError } from "../db/client.ts";
import { reserveQuota,success,failure } from "../db/session.ts";
import { nowIso } from "../db/validation.ts";
import { runWatchScheduler } from "./scheduler.ts";
import { adaptTicketVerifier } from "./verification.ts";

/** Trusted scheduled-job hook, usable by Worker or Vercel. Max one invocation
 * per UTC hour across instances, one maintenance reservation per UTC day,
 * one due target per invocation and <=16 actual watch checks/day.
 * No search provider or model requests; B verifies only the official page.
 */
export async function runWorkspaceWatchJob(db:WorkspaceDb,service:EventService=eventService,clock=nowIso){
 const now=clock(),hour=now.slice(0,13);
 if(!await reserveQuota(db,"watch-cron:"+hour,1,now))return {skipped:true,reason:"already_reserved_this_hour"} as const;
 const maintenance=await reserveQuota(db,"watch-maintenance",1,now);
 const gateway=createWorkspaceEventGateway(db,service,clock);
 const result=await runWatchScheduler(db,adaptTicketVerifier(input=>gateway.verifyTicketAvailability(input)),{
  now:clock,maintenance,maxChecks:1,dailyLimit:16,timeoutMs:15_000,
 });
 return {skipped:false,maintenance,...result};
}
function validBearer(header:string|null,secret:string):boolean{
 if(!header||header.length>1024)return false;
 const hash=(s:string)=>createHash("sha256").update(s).digest();
 return timingSafeEqual(hash(header),hash("Bearer "+secret));
}
/** Vercel-compatible GET handler. Authentication happens before DB access.
 * No caller-controlled time, owner, target, quotas or provider arguments.
 * Disabled by default; no cookies/user-agent/query-string authentication.
 */
export function createWatchCronHandler(deps:{db?:()=>WorkspaceDb;run?:(db:WorkspaceDb)=>Promise<unknown>;env?:()=>Record<string,string|undefined>}={}){
 return async(req:Request):Promise<Response>=>{
  try{
   const env=(deps.env??(()=>process.env))(),secret=env.CRON_SECRET;
   if(env.WATCH_CRON_ENABLED!=="1"||!secret||secret.length<32||secret.length>512)
     throw new WorkspaceError("SERVICE_UNAVAILABLE","Watch cron is not enabled.",503);
   if(req.method!=="GET")throw new WorkspaceError("METHOD_NOT_ALLOWED","GET is required.",405);
   if(!validBearer(req.headers.get("authorization"),secret))throw new WorkspaceError("UNAUTHORIZED","Invalid cron authorization.",401);
   const data=await (deps.run??runWorkspaceWatchJob)((deps.db??getWorkspaceDb)());
   return success(data);
  }catch(error){return failure(error);}
 };
}
