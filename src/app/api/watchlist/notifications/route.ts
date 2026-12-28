import { workspaceRoute,readJson,success } from "../../../../server/db/session.ts";
import { id,obj } from "../../../../server/db/validation.ts";
import { listNotifications,markNotificationRead } from "../../../../server/watchlist/index.ts";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 return workspaceRoute(req,async(db,session)=>success({notifications:await listNotifications(db,session.ownerId)},session));
}
export async function PATCH(req:Request){
 return workspaceRoute(req,async(db,session)=>{
  const body=obj(await readJson(req));
  const notification=await markNotificationRead(db,session.ownerId,id(body.id));
  return success({notification},session);
 });
}
