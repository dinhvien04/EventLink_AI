import { workspaceRoute,readJson,success,deleteWorkspace,expiredCookie } from "../../../../server/db/session.ts";
import { obj,consent } from "../../../../server/db/validation.ts";
export const dynamic="force-dynamic";
export async function DELETE(req:Request){
 return workspaceRoute(req,async(db,session)=>{
  consent(obj(await readJson(req)).consent);
  await deleteWorkspace(db,session.ownerId);
  return success({deleted:true},{ownerId:session.ownerId,setCookie:expiredCookie(req)});
 });
}
