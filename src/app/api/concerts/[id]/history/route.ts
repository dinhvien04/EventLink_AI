import { concertControllers } from "../../../../../server/db/concerts/catalog.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 return concertControllers.history(req,(await params).id);
}
