import {relationsEnabled} from "./catalog-relations.ts";
import { InputError, object, parseSearch } from "../events/validation.ts";
import { canonicalUrl } from "../search/url.ts";
import { rows, type SqlValue, type WorkspaceDb } from "./client.ts";

type Point = {latitude:number; longitude:number; radiusKm:number};
export type MapFilter = {
  bounds:number[];
  near?:Point;
  after?:{mm:number; id:string};
};
export type MapCandidate = {
  id:string; starts_at:string|null; mm:number;
  venue:string; city:string; latitude_e6:number; longitude_e6:number;
  source_url:string; verified_at:string;
};
const invalid=():never=>{throw new InputError("Invalid map parameters.");};
function number(value:unknown,max:number){
  return typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=max?value:invalid();
}
export const mapCursor=({mm,id}:Pick<MapCandidate,"mm"|"id">)=>
  Buffer.from(JSON.stringify([mm,id])).toString("base64url");

export function mapParams(body:unknown){
  const {bbox,near,filters,limit=20,cursor}=object(body,["bbox","near","filters","limit","cursor"]);
  if(typeof limit!=="number"||!Number.isInteger(limit)||limit<1||limit>20)throw new InputError("Invalid limit.");
  if(!near&&bbox===undefined)invalid();
  const map:MapFilter={bounds:[-180,-90,180,90]};
  if(bbox!==undefined){
    if(!Array.isArray(bbox)||bbox.length!==4)return invalid();
    const [west,south,east,north]=bbox.map((x,i)=>number(x,i%2?90:180));
    if(west>=east||south>=north)invalid();
    map.bounds=[west,south,east,north];
  }
  if(near!==undefined){
    const p=object(near,["latitude","longitude","radiusKm"]);
    const latitude=number(p.latitude,90),longitude=number(p.longitude,180),radiusKm=number(p.radiusKm,50);
    if(![2,5,10,20,50].includes(radiusKm))invalid();
    map.near={latitude,longitude,radiusKm};
    // Conservative latitude prefilter, including polar and dateline cases.
    map.bounds[1]=Math.max(map.bounds[1],latitude-radiusKm/110);
    map.bounds[3]=Math.min(map.bounds[3],latitude+radiusKm/110);
  }
  if(cursor!==undefined){
    if(typeof cursor!=="string"||cursor.length>400)return invalid();
    try{
      const [mm,id]=JSON.parse(Buffer.from(cursor,"base64url").toString());
      if(!Number.isSafeInteger(mm)||mm<0||mm>(map.near?map.near.radiusKm*1e6:0)||
        typeof id!=="string"||!/^[\w.:@-]{1,160}$/.test(id)||mapCursor({mm,id})!==cursor)invalid();
      map.after={mm,id};
    }catch{return invalid();}
  }
  return {search:parseSearch(filters===undefined?{}:filters),limit,map};
}

// Use a bounded keyset in the database. Distances are ordered in millimetres,
// not by a rounded UI label. No location is stored in a session or cursor.
export async function mapPage(db:WorkspaceDb,map:MapFilter,where:string,params:SqlValue[],now:string,limit:number){
  const [w,s,e,n]=map.bounds;
  const args:SqlValue[]=[];
  let distance="0";
  if(map.near){
    const {latitude,longitude}=map.near;
    const a=`sin(radians(g.latitude_e6/1000000.0-CAST(? AS DOUBLE PRECISION))/2)`;
    const b=`sin(radians(g.longitude_e6/1000000.0-CAST(? AS DOUBLE PRECISION))/2)`;
    const h=`(${a}*${a}+cos(radians(CAST(? AS DOUBLE PRECISION)))*cos(radians(g.latitude_e6/1000000.0))*${b}*${b})`;
    // The latitude band may include the antipode. Clamp before asin.
    distance=`CAST(round(12742017600.0*asin(sqrt(CASE WHEN ${h}>1 THEN 1 ELSE ${h} END))) AS BIGINT)`;
    for(let i=0;i<2;i++)args.push(...[latitude,latitude,latitude,longitude,longitude].map(String));
  }
  // Compare in the original units. Multiplication alone can turn an exact
  // inclusive edge such as 16.000001 into 16000001.000000002.
  function edge(value:number,lower:boolean){
    const nearest=Math.round(value*1e6);
    if(lower)return nearest/1e6<value?nearest+1:nearest;
    return nearest/1e6>value?nearest-1:nearest;
  }
  args.push(edge(s,true),edge(n,false),edge(w,true),edge(e,false),now,now,...params);
  let filter="mm<=?";
  args.push((map.near?.radiusKm??0)*1e6);
  if(map.after){
    filter+=" AND (mm>? OR (mm=? AND id>?))";
    args.push(map.after.mm,map.after.mm,map.after.id);
  }
  return rows<MapCandidate>(db,`SELECT * FROM (
    SELECT e.id,e.starts_at,g.venue,g.city,g.latitude_e6,g.longitude_e6,g.source_url,g.verified_at,${distance} AS mm
    FROM ${relationsEnabled()?"workspace_public_session_points":"workspace_catalog_locations"} g JOIN workspace_events e ON e.id=g.event_id AND e.venue=g.venue AND e.city=g.city
    WHERE g.latitude_e6 BETWEEN ? AND ? AND g.longitude_e6 BETWEEN ? AND ?
      AND g.verified_at<=? AND g.expires_at>? AND ${where}
  ) markers WHERE ${filter} ORDER BY mm,id LIMIT ?`,...args,limit+1);
}

export function publicPoint(row:MapCandidate,near:boolean){
  if(!row.source_url.startsWith("https://")||canonicalUrl(row.source_url)!==row.source_url)return null;
  return {latitude:row.latitude_e6/1e6,longitude:row.longitude_e6/1e6,sourceUrl:row.source_url,
    verifiedAt:row.verified_at,distanceKm:near?row.mm/1e6:null};
}
