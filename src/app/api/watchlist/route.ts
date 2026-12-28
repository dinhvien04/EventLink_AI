import { workspaceRoute,readJson,success } from "../../../server/db/session.ts";
import { id } from "../../../server/db/validation.ts";
import { addWatch,changeWatch,listWatches,removeWatch,listNotifications } from "../../../server/watchlist/index.ts";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 return workspaceRoute(req,async(db,session)=>{
   const [watches,notifications]=await Promise.all([listWatches(db,session.ownerId),listNotifications(db,session.ownerId)]);
   return success({watches,notifications},session);
 });
}
export async function POST(req:Request){
 return workspaceRoute(req,async(db,session)=>success({watch:await addWatch(db,session.ownerId,await readJson(req))},session,201));
}
export async function PATCH(req:Request){
 return workspaceRoute(req,async(db,session)=>success({watch:await changeWatch(db,session.ownerId,await readJson(req))},session));
}
export async function DELETE(req:Request){
 return workspaceRoute(req,async(db,session)=>{
  const watchId=id(new URL(req.url).searchParams.get("id"));
  await removeWatch(db,session.ownerId,watchId);
  return success({id:watchId,deleted:true},session);
 });
}
