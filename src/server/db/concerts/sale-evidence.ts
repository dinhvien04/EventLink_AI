import type { Evidence } from "../../../contracts/eventlink.ts";
import { configuredTrust } from "../../events/extraction.ts";
import { canonicalUrl } from "../../search/url.ts";
import { authoritative, fresh } from "../catalog.ts";
import { instant } from "../validation.ts";

/** The collector emits an exact structured UTC claim, never a guessed date
 * from free text. A sale reminder is an announcement, not proof of stock. */
export function verifiedSaleStart(value:unknown,evidence:Evidence[],observedAt:string|null){
 const claims=evidence.filter(e=>e.claim==="ticket_sale_start");
 try{
  const at=instant(value,"onSaleAt"),observed=instant(observedAt,"observedAt");
  if(!at||!observed||!claims.length)return null;
  const trust=configuredTrust();
  if(!claims.every(e=>authoritative(e.sourceType)&&trust.sourceType(e.url)===e.sourceType&&
    canonicalUrl(e.url)===e.url&&e.url.startsWith("https://")&&fresh(e.retrievedAt,observed,120_000)&&
    e.excerpt==="Offer.availabilityStarts="+at))return null;
  return {at,proof:claims};
 }catch{return null;}
}

/** Bind a metadata claim to this exact public canonical evidence snapshot:
 * a reused evidence ID or a historical announcement alone is insufficient. */
export function sameSaleProof(a:Evidence,b:Evidence):boolean{
 return a.id===b.id&&a.url===b.url&&a.sourceType===b.sourceType&&a.retrievedAt===b.retrievedAt&&
  a.claim===b.claim&&a.excerpt===b.excerpt;
}
