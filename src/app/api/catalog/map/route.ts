import {mapParams} from "../../../../server/db/catalog-map.ts";
import {catalogEnabled,queryCatalog} from "../../../../server/db/catalog-search.ts";
import {getWorkspaceDb,WorkspaceError} from "../../../../server/db/client.ts";
import {failure,guardOrigin,readJson,success} from "../../../../server/db/session.ts";
import {InputError} from "../../../../server/events/validation.ts";

export const runtime="nodejs";
export const dynamic="force-dynamic";

// Body only. Keep the requesting device location out of URLs, logs and storage.
export async function POST(req:Request){
  try{
    guardOrigin(req);
    if(new URL(req.url).search)throw new InputError("Unexpected parameters.");
    const {search,map,limit}=mapParams(await readJson(req));
    if(!catalogEnabled()||process.env.EVENTLINK_CATALOG_MAP_ENABLED!=="1")
      throw new WorkspaceError("SERVICE_UNAVAILABLE","Map unavailable.",503);
    const data=await queryCatalog(getWorkspaceDb(),search,new Date().toISOString(),{limit,map});
    return success(data);
  }catch(e){
    if(e instanceof InputError)return failure(new WorkspaceError("BAD_REQUEST","Invalid map filters.",400));
    if(e instanceof WorkspaceError&&e.status<500)return failure(e);
    return failure(new WorkspaceError("SERVICE_UNAVAILABLE","Map unavailable.",503));
  }
}
