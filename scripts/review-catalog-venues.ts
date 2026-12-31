import {createHash} from "node:crypto";
import {vietnamDayStart} from "../src/lib/event-lifecycle.ts";
import {activeCatalogWindow} from "../src/server/db/catalog-lifecycle.ts";
import {one,sql,type WorkspaceDb} from "../src/server/db/client.ts";
import {isManualScheduleUrl, manualCatalogTrust} from "../src/server/events/manual-catalog-trust.ts";
import {authoritative} from "../src/server/db/catalog.ts";

type Venue={
  eventId:string; venue:string; city:string; latitudeE6:number; longitudeE6:number;
  sourceUrl:string; policyUrl:string; permissionRef:string; verifiedAt:string; expiresAt:string;
  status:string; method?:string; confidence?:string;
};
type Schedule={venue:string;city:string;starts_at:string;ends_at:string|null;official_url:string};
type Approval={digest:string;validUntil:string};
export type VenueReview={approved:ReadonlyMap<string,Approval>;revoked:ReadonlySet<string>};
const instant=(s:string)=>typeof s==="string"&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
export const venueDigest=(p:Venue,s:Schedule)=>createHash("sha256").update(JSON.stringify(
  [Object.entries(p).sort(([a],[b])=>a.localeCompare(b)),s.official_url,s.starts_at,s.ends_at]
)).digest("hex");

// Match the exact attribution, item and policy, never just the domain.
// ODbL and any other unreviewed license need separate downstream review.
function source(p:Venue){
  if(typeof p.permissionRef!=="string"||typeof p.sourceUrl!=="string")return false;
  const item=/^https:\/\/www\.wikidata\.org\/wiki\/(Q[1-9]\d*)$/.exec(p.sourceUrl)?.[1];
  if(item)return p.policyUrl==="https://www.wikidata.org/wiki/Wikidata:Licensing"&&
    /^CC0-1\.0 Wikidata (Q[1-9]\d*) P625 rev [1-9]\d{0,18}$/.exec(p.permissionRef)?.[1]===item
    && (p.method??"P625")==="P625";
  return p.sourceUrl==="https://ourairports.com/airports/VVVD/"&&p.policyUrl==="https://ourairports.com/data/"&&
    ["Public Domain OurAirports VVVD","OurAirports Public Domain VVVD"].includes(p.permissionRef)&&
    (p.method??"airport reference point")==="airport reference point";
}

export async function reviewVenues(db:WorkspaceDb,input:unknown,now:string,
  review:VenueReview={approved:new Map(),revoked:new Set()},apply=false){
  if(!Array.isArray(input)||input.length>500||!instant(now))throw Error("Invalid venue batch.");
  const counts=new Map<string,number>();
  for(const p of input)counts.set(p?.eventId,(counts.get(p?.eventId)??0)+1);
  const active=activeCatalogWindow(now);
  const results=[];
  for(const p of input as Venue[]){
    const eventId=typeof p?.eventId==="string"&&/^event_[0-9a-f]{24}$/.test(p.eventId)?p.eventId:null;
    const report=(status:string,digest?:string)=>({eventId,status,digest});
    if(!eventId){results.push(report("INVALID_ID"));continue;}
    if(counts.get(eventId)!==1){results.push(report("DUPLICATE"));continue;}
    if(p.status==="REVOKED"||review.revoked.has(p.sourceUrl)){results.push(report("REVOKED"));continue;}
    const s=await one<Schedule>(db,"SELECT e.venue,e.city,e.starts_at,e.ends_at,e.official_url FROM workspace_events e WHERE e.id=? AND "+active.sql,eventId,...(active.params??[]));
    if(!s?.starts_at||!s.official_url||!s.venue||!s.city){results.push(report("MISSING_OR_INACTIVE"));continue;}
    if(s.city!==p.city||s.venue!==p.venue){results.push(report("VENUE_MISMATCH"));continue;}
    if(!isManualScheduleUrl(s.official_url)&&!authoritative(manualCatalogTrust().sourceType(s.official_url))){
      results.push(report("SCHEDULE_RIGHTS"));continue;
    }
    if(p.latitudeE6==null||p.longitudeE6==null){results.push(report("MISSING_POINT"));continue;}
    if(!source(p)){results.push(report("SOURCE_REVIEW"));continue;}
    const end=s.ends_at??new Date(vietnamDayStart(Date.parse(s.starts_at))+86400000).toISOString();
    if(!instant(p.verifiedAt)||!instant(p.expiresAt)||p.verifiedAt>now||p.expiresAt<=now||p.expiresAt>end){
      results.push(report("INVALID_WINDOW"));continue;
    }
    if(!Number.isSafeInteger(p.latitudeE6)||!Number.isSafeInteger(p.longitudeE6)||
       p.latitudeE6<8000000||p.latitudeE6>24000000||p.longitudeE6<102000000||p.longitudeE6>118000000||
       (p.confidence!==undefined&&p.confidence!=="HIGH")){
      results.push(report("ACCURACY_REVIEW"));continue;
    }
    const digest=venueDigest(p,s),grant=review.approved.get(eventId);
    if(p.status!=="APPROVED"||p.confidence!=="HIGH"||!p.method||grant?.digest!==digest||
      !instant(grant.validUntil)||grant.validUntil<p.expiresAt){
      results.push(report("PENDING_REVIEW",digest));continue;
    }
    if(!apply){results.push(report("ELIGIBLE",digest));continue;}
    // Insert only. Check the same schedule and lifecycle again inside the
    // transaction. Never replace a changed point or resurrect a revoked one.
    const [write,read]=await db.batch([
      sql(`INSERT INTO workspace_catalog_locations
        (event_id,venue,city,latitude_e6,longitude_e6,source_url,permission_ref,verified_at,expires_at)
        SELECT e.id,e.venue,e.city,?,?,?,?,?,? FROM workspace_events e
        WHERE e.id=? AND e.venue=? AND e.city=? AND e.official_url=? AND e.starts_at=?
        AND ${s.ends_at?"e.ends_at=?":"e.ends_at IS NULL"} AND ${active.sql}
        ON CONFLICT(event_id) DO NOTHING RETURNING event_id`,
        p.latitudeE6,p.longitudeE6,p.sourceUrl,p.permissionRef,p.verifiedAt,p.expiresAt,
        eventId,p.venue,p.city,s.official_url,s.starts_at,...(s.ends_at?[s.ends_at]:[]),...(active.params??[])),
      sql(`SELECT event_id FROM workspace_catalog_locations WHERE event_id=? AND venue=? AND city=?
        AND latitude_e6=? AND longitude_e6=? AND source_url=? AND permission_ref=? AND verified_at=? AND expires_at=?`,
        eventId,p.venue,p.city,p.latitudeE6,p.longitudeE6,p.sourceUrl,p.permissionRef,p.verifiedAt,p.expiresAt)
    ]);
    results.push(report(write.rows.length?"INSERTED":read.rows.length?"REPLAYED":"CONFLICT",digest));
  }
  return results;
}
