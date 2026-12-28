import { catalogEnabled } from "../../../../../../server/db/catalog-search.ts";
import { concertHistory } from "../../../../../../server/db/concerts/catalog.ts";
import { getWorkspaceDb,WorkspaceError } from "../../../../../../server/db/client.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  if(!catalogEnabled())throw new WorkspaceError("SERVICE_UNAVAILABLE","Catalog disabled",503);
  return Response.json({ok:true,data:await concertHistory(getWorkspaceDb(),req,(await params).id,new Date().toISOString(),true)},{headers});
 }catch(error){
  const status=error instanceof WorkspaceError&&[400,404].includes(error.status)?error.status:503;
  return Response.json({ok:false,error:{code:status===404?"NOT_FOUND":status===400?"BAD_REQUEST":"SERVICE_UNAVAILABLE",message:status===404?"Không tìm thấy vé trong danh mục.":status===400?"Tham số truy vấn không hợp lệ.":"Lịch sử vé hiện chưa khả dụng."}},{status,headers});
 }
}
