import type { VerifyTicketRequest, VerifyTicketResponse } from "../../contracts/eventlink.ts";
import { authoritative, fresh } from "../db/catalog.ts";
import { instant } from "../db/validation.ts";
import type { WatchVerifier } from "./scheduler.ts";

/** B's source extractor emits deterministic ticket_status evidence in the form
 * category=...; availabilityStarts=<UTC>; [other documented structured signals].
 * Decode ONLY a unique, explicit future timestamp on a fresh authorized
 * UPCOMING_RELEASE result. This does not scrape a page or guess from free text.
 * If B later exposes releaseAt directly, prefer the agreed structured field.
 */
export function explicitUpcomingRelease(result:VerifyTicketResponse):string|null{
 if(result.status!=="UPCOMING_RELEASE"||!result.checkedAt)return null;
 const times=new Set<string>();
 for(const e of result.evidence){
  if(e.claim!=="ticket_status"||!authoritative(e.sourceType)||!fresh(e.retrievedAt,result.checkedAt,120_000))continue;
  const value=e.excerpt;
  // B truncates excerpts to 400 characters; never parse a potentially truncated field.
  if(!value||value.length>=400||!value.startsWith("category="))return null;
  const segments=value.split("; ");
  const first=segments.shift()!;
  if(!first.slice("category=".length)||first.includes(";"))return null;
  if(segments.some(s=>!/^(?:availability|eventStatus)=[A-Za-z]+$/.test(s)&&
     !/^(?:availabilityStarts|availabilityEnds|endDate)=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)))return null;
  const starts=segments.filter(s=>s.startsWith("availabilityStarts="));
  if(starts.length!==1)return null;
  try{
   const stamp=instant(starts[0].slice("availabilityStarts=".length),"releaseAt");
   if(!stamp||stamp<=result.checkedAt)return null;
   times.add(stamp);
  }catch{return null;}
 }
 return times.size===1?[...times][0]:null;
}
/** Bridge B's real API signature; no null fields or search calls. The optional
 * AbortSignal can be propagated if B supports it. Today's B service has its
 * own bounded request deadline, but does not accept cancellation.
 */
export function adaptTicketVerifier(verify:(request:VerifyTicketRequest,signal?:AbortSignal)=>Promise<VerifyTicketResponse>):WatchVerifier{
 return async(request,signal)=>{
  signal.throwIfAborted();
  const result=await verify({eventId:request.eventId,...(request.offerId?{offerId:request.offerId}:{}),
    ...(request.officialUrl?{officialUrl:request.officialUrl}:{})},signal);
  signal.throwIfAborted();
  // An unavailable/stale response without checkedAt is a failed check, not a new observation.
  if(result.checkedAt===null)throw new Error("Verification unavailable.");
  return {...result,releaseAt:explicitUpcomingRelease(result)};
 };
}
