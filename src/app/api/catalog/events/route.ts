import { catalogEnabled,catalogQueryParams,queryCatalog } from "../../../../server/db/catalog-search.ts";
import { reportCatalogFailure } from "../../../../server/db/catalog-diagnostics.ts";
import { getWorkspaceDb } from "../../../../server/db/client.ts";
import { InputError } from "../../../../server/events/validation.ts";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 let stage: "database_config" | "database_read" = "database_config";
 try{
  if(!catalogEnabled()){
    reportCatalogFailure("catalog","catalog_disabled");
    return Response.json({ok:false,error:{code:"SERVICE_UNAVAILABLE",message:"Danh mục sự kiện chưa được kích hoạt."}},{status:503,headers});
  }
  const {search,limit,cursor,relations}=catalogQueryParams(new URL(request.url));
  const db=getWorkspaceDb();
  stage="database_read";
  const data=await queryCatalog(db,search,new Date().toISOString(),{limit,cursor,relations});
  return Response.json({ok:true,data},{headers});
 }catch(e){
  const bad=e instanceof InputError;
  if(!bad)reportCatalogFailure("catalog",stage,e);
  return Response.json({ok:false,error:{code:bad?"BAD_REQUEST":"SERVICE_UNAVAILABLE",message:bad?"Bộ lọc tìm kiếm không hợp lệ.":"Danh mục sự kiện hiện chưa khả dụng."}},{status:bad?400:503,headers});
 }
}
