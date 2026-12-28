import { workspaceRoute,readJson,success } from "../../../server/db/session.ts";
import { id } from "../../../server/db/validation.ts";
import { createImpact,updateImpact,listImpact,deleteImpact } from "../../../server/impact/index.ts";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 return workspaceRoute(req,async(db,session)=>success({records:await listImpact(db,session.ownerId)},session));
}
export async function POST(req:Request){
 // Direct user submission of measurements; no model tool may call this write.
 return workspaceRoute(req,async(db,session)=>success({record:await createImpact(db,session.ownerId,await readJson(req))},session,201));
}
export async function PATCH(req:Request){
 return workspaceRoute(req,async(db,session)=>{
  const recordId=id(new URL(req.url).searchParams.get("id"));
  return success({record:await updateImpact(db,session.ownerId,recordId,await readJson(req))},session);
 });
}
export async function DELETE(req:Request){
 return workspaceRoute(req,async(db,session)=>{
  const recordId=id(new URL(req.url).searchParams.get("id"));
  await deleteImpact(db,session.ownerId,recordId);
  return success({id:recordId,deleted:true},session);
 });
}
