import { parseConcertInstant } from '../events/extraction.ts';
import { checkedUrl } from '../search/reader.ts';
import { canonicalUrl } from '../search/url.ts';
import type { ConcertSource } from './collector.ts';

/** Operator attestation, not proof of provider consent. No source receives a
 * default entry. Keep the actual written approval outside runtime config.
 * The permission must cover scheduled reads, persistence, display and alerts
 * across the entire bounded collector and retention contract. */
export interface CollectionPermission {
 sourceId:string;
 sourceUrl:string;
 kind:ConcertSource['kind'];
 detailUrls:string[];
 permissionRef:string;
 expiresAt:string;
 scope:'scheduled_read_store_display_notify';
}
export type CollectionAuthorization=(source:ConcertSource,now:string)=>CollectionPermission|null;

function exactHttps(value:unknown):value is string {
 if(typeof value!=='string'||!value.startsWith('https://')||canonicalUrl(value)!==value)return false;
 try{checkedUrl(value);return true;}catch{return false;}
}
function valid(value:unknown):value is CollectionPermission {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return typeof v.sourceId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/.test(v.sourceId)&&
  exactHttps(v.sourceUrl)&&(v.kind==='event'||v.kind==='listing')&&
  typeof v.permissionRef==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(v.permissionRef)&&
  typeof v.expiresAt==='string'&&parseConcertInstant(v.expiresAt)===v.expiresAt&&
  v.scope==='scheduled_read_store_display_notify'&&Array.isArray(v.detailUrls)&&v.detailUrls.length<=5&&
  (v.kind==='listing'||v.detailUrls.length===0)&&
  v.detailUrls.every(url=>exactHttps(url)&&url!==v.sourceUrl&&new URL(url).origin===new URL(v.sourceUrl as string).origin)&&
  new Set(v.detailUrls).size===v.detailUrls.length;
}
/** Fail closed on a malformed manifest, duplicate source ID, exact root/kind
 * mismatch, or expiry. Only server-owned configuration can supply this. */
export function collectionPermissionFor(source:ConcertSource,now:string,raw:string|undefined):CollectionPermission|null {
 if(!raw||raw.length>32768||parseConcertInstant(now)!==now)return null;
 try{
  const entries:unknown=JSON.parse(raw);
  if(!Array.isArray(entries)||entries.length>50||!entries.every(valid)||new Set(entries.map(v=>v.sourceId)).size!==entries.length)return null;
  return entries.find(v=>v.sourceId===source.id&&v.sourceUrl===source.url&&v.kind===source.kind&&v.expiresAt>now)??null;
 }catch{return null;}
}

/** Daily event discovery reuses exact, direct-event collection attestations.
 * Search hits may be inspected as leads, but only exact approved root URLs
 * may be read. Never infer permission from a hostname or indexed snippet. */
export function eventDiscoveryPermissions(now:string,raw:string|undefined):CollectionPermission[] {
 if(!raw||raw.length>32768||parseConcertInstant(now)!==now)return [];
 try{
  const entries:unknown=JSON.parse(raw);
  if(!Array.isArray(entries)||entries.length>50||!entries.every(valid)||
    new Set(entries.map(v=>v.sourceId)).size!==entries.length||new Set(entries.map(v=>v.sourceUrl)).size!==entries.length)return [];
  return entries.filter(v=>v.kind==="event"&&v.expiresAt>now);
 }catch{return [];}
}
