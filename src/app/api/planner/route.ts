import { guardOrigin,readJson,success,failure,sessionFor } from "../../../server/db/session.ts";
import type { Session } from "../../../server/db/session.ts";
import { getWorkspaceDb,WorkspaceError } from "../../../server/db/client.ts";
import type { WorkspaceDb } from "../../../server/db/client.ts";
import { obj } from "../../../server/db/validation.ts";
import { planEventTrip } from "../../../server/planner/index.ts";
export const dynamic="force-dynamic";
// Pure manual estimates consume no provider calls and no database writes.
// A local per-instance guard limits arithmetic work; lead may add a platform-level limit.
let windowStart=0,count=0;
export async function POST(req:Request){
 let session:Session|undefined;
 try{
  guardOrigin(req);
  const now=Date.now();if(now-windowStart>=60000){windowStart=now;count=0;}
  if(++count>120)throw new WorkspaceError("RATE_LIMITED","Planner request limit reached.",429);
  const body=obj(await readJson(req));
  let db:WorkspaceDb|null=null;
  if(body.eventId!==null&&body.eventId!==undefined){
   // If D1 is intentionally unconfigured, manual calculation still works with explicit
   // unknown ticket/alternative fields. No fake database success or simulated data.
   try{db=getWorkspaceDb();}
   catch(e){if(!(e instanceof WorkspaceError&&e.code==="WORKSPACE_UNAVAILABLE"))throw e;}
   if(db)session=await sessionFor(req,db);
  }
  return success(await planEventTrip(body,db),session);
 }catch(e){return failure(e,session);}
}
