import {reportCatalogFailure} from "../../../../server/db/catalog-diagnostics.ts";
import {mapParams} from "../../../../server/db/catalog-map.ts";
import {catalogEnabled,queryCatalog} from "../../../../server/db/catalog-search.ts";
import {getWorkspaceDb,WorkspaceError} from "../../../../server/db/client.ts";
import {failure,guardOrigin,readJson,success} from "../../../../server/db/session.ts";
import {InputError} from "../../../../server/events/validation.ts";

export const runtime="nodejs";
export const dynamic="force-dynamic";

// Per-instance protection for the expensive distance sort. No device identifiers.
const maxConcurrentReads=8;
let activeReads=0;

// Body only. Keep the requesting device location out of URLs, logs and storage.
export async function POST(req:Request){
  let stage:Parameters<typeof reportCatalogFailure>[1]="database_config";
  try{
    guardOrigin(req);
    if(new URL(req.url).search)throw new InputError("Unexpected parameters.");
    const {search,map,limit}=mapParams(await readJson(req));
    if(!catalogEnabled()||process.env.EVENTLINK_CATALOG_MAP_ENABLED!=="1"){
      stage=catalogEnabled()?"map_disabled":"catalog_disabled";
      throw new WorkspaceError("SERVICE_UNAVAILABLE","Map unavailable.",503);
    }
    if(activeReads>=maxConcurrentReads){
      const busy=failure(new WorkspaceError("RATE_LIMITED","Map busy.",429));
      busy.headers.set("retry-after","2");
      return busy;
    }
    const db=getWorkspaceDb();
    stage="database_read";
    activeReads++;
    try{
      return success(await queryCatalog(db,search,new Date().toISOString(),{limit,map}));
    }finally{activeReads--;}
  }catch(e){
    if(e instanceof InputError)return failure(new WorkspaceError("BAD_REQUEST","Invalid map filters.",400));
    if(e instanceof WorkspaceError&&e.status<500)return failure(e);
    reportCatalogFailure("map",stage,e);
    return failure(new WorkspaceError("SERVICE_UNAVAILABLE","Map unavailable.",503));
  }
}
