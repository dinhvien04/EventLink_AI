import { createHash } from "node:crypto";
import { canonicalUrl } from "../search/url.ts";

/** Operator-only guard for the reviewed production catalog import. This is an
 * accidental-target/data/expiry boundary, NOT a signature verifier or a grant
 * of third-party rights. The approval must be obtained and checked out of band. */
export const CATALOG_PRODUCTION_TARGET = {
 projectId:"odd-surf-27396771",branchId:"br-empty-bird-bs41ckgy",
 database:"neondb",endpoint:"ep-misty-scene-bstwrnvh.c-7.ap-southeast-1.aws.neon.tech",role:"neondb_owner",
} as const;
const deny=():never=>{throw new Error("Production catalog approval or target invalid.");};
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!v||typeof v!=="object"||Array.isArray(v))return deny();
 const x=v as Record<string,unknown>;
 if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))return deny();
 return x;
}
function text(v:unknown,max:number):string {
 if(typeof v!=="string"||!v.trim()||v.length>max||v!==v.trim()||/[\u0000-\u001f\u007f]/.test(v))return deny();
 return v;
}
function instant(v:unknown):number {
 const s=text(v,32),t=Date.parse(s);
 if(!Number.isFinite(t)||new Date(t).toISOString()!==s)return deny();
 return t;
}
function checkedUrl(v:unknown):string{
 const s=text(v,2048);if(!s.startsWith("https://")||canonicalUrl(s)!==s)return deny();return s;
}

export function validateProductionCatalogImport(payload:Buffer,approval:unknown,dsn:string,now:string){
 const current=instant(now),a=record(approval,["version","action","target","ownerApprovalRef","approvedAt","expiresAt","payloadSha256","reviewRef","sources"]);
 if(a.version!==1||a.action!=="production_catalog_manual_import")return deny();
 const target=record(a.target,Object.keys(CATALOG_PRODUCTION_TARGET));
 if(Object.entries(CATALOG_PRODUCTION_TARGET).some(([k,v])=>target[k]!==v))return deny();
 text(a.ownerApprovalRef,300);
 const approved=instant(a.approvedAt),expires=instant(a.expiresAt);
 if(approved>current||expires<current+300_000||expires-approved>86_400_000)return deny();
 const sha=text(a.payloadSha256,64),reviewRef=text(a.reviewRef,200);
 if(!/^[a-f0-9]{64}$/.test(sha)||payload.length===0||payload.length>524288||
    createHash("sha256").update(payload).digest("hex")!==sha||
    !/^https:\/\/github\.com\/dinhvien04\/EventLink_AI\/commit\/[a-f0-9]{40}$/.test(reviewRef))return deny();
 const u=new URL(dsn);
 if(!["postgres:","postgresql:"].includes(u.protocol)||u.hostname!==CATALOG_PRODUCTION_TARGET.endpoint||
    decodeURIComponent(u.username)!==CATALOG_PRODUCTION_TARGET.role||!u.password||
    u.pathname!=="/"+CATALOG_PRODUCTION_TARGET.database||u.hash||(u.port&&u.port!=="5432")||
    [...u.searchParams.keys()].some(k=>!["sslmode","channel_binding"].includes(k)||u.searchParams.getAll(k).length!==1)||
    !["require","verify-full"].includes(u.searchParams.get("sslmode")??"")||
    (u.searchParams.has("channel_binding")&&!["require","prefer"].includes(u.searchParams.get("channel_binding")!)))return deny();
 const body=record(JSON.parse(payload.toString("utf8")),["version","items"]);
 if(body.version!==1||!Array.isArray(body.items)||body.items.length<1||body.items.length>12||
    !Array.isArray(a.sources)||a.sources.length<1||a.sources.length>12)return deny();
 const grants=new Map<string,string>();
 for(const value of a.sources){
  const g=record(value,["sourceId","sourceUrl","scope","permissionRef","expiresAt"]);
  const sourceId=text(g.sourceId,128),url=checkedUrl(g.sourceUrl);
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(sourceId)||g.scope!=="manual_store_display"||instant(g.expiresAt)<current+300_000||
     grants.has(sourceId)||[...grants.values()].includes(url))return deny();
  text(g.permissionRef,300);grants.set(sourceId,url);
 }
 const used=new Set<string>();
 for(const raw of body.items){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return deny();
  const item=raw as Record<string,unknown>,source=text(item.sourceId,128);
  if(!item.event||typeof item.event!=="object"||Array.isArray(item.event))return deny();
  const event=item.event as Record<string,unknown>;
  const approvedUrl=grants.get(source);
  if(approvedUrl!==checkedUrl(event.officialUrl))return deny();
  // This operator format grants exactly one URL per registry source. A trusted
  // host is not a licence for other pages or ticket links. Fail closed before
  // connecting; multi-URL evidence requires a separately reviewed grant format.
  if(!Array.isArray(event.evidence)||!event.evidence.length||!Array.isArray(event.offers))return deny();
  for(const rawEvidence of event.evidence){
   if(!rawEvidence||typeof rawEvidence!=="object"||Array.isArray(rawEvidence)||
      checkedUrl((rawEvidence as Record<string,unknown>).url)!==approvedUrl)return deny();
  }
  for(const rawOffer of event.offers){
   if(!rawOffer||typeof rawOffer!=="object"||Array.isArray(rawOffer))return deny();
   const booking=(rawOffer as Record<string,unknown>).bookingUrl;
   if(booking!=null&&checkedUrl(booking)!==approvedUrl)return deny();
  }
  used.add(source);
 }
 if(used.size!==grants.size)return deny();
 return {version:1 as const,reviewRef,items:body.items as unknown[]};
}
