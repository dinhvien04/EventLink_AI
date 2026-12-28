import { checkedUrl } from "../search/reader.ts";
import { canonicalUrl } from "../search/url.ts";
import { isRecord } from "../search/types.ts";
import { parseConcertInstant, trusted, type TrustPolicy } from "../events/extraction.ts";
import type { PreferredSearchProvider } from "../search/service.ts";

export interface ProviderGrant {provider:PreferredSearchProvider; permissionRef:string; expiresAt:string; scope:"scheduled_search"}
export interface SourceGrant {origin:string; pathPrefix:string; allowQuery:boolean; permissionRef:string; expiresAt:string; scope:"scheduled_read_store_display"}
const ref=(value:unknown):value is string=>typeof value==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(value);
const time=(value:unknown):value is string=>typeof value==="string"&&parseConcertInstant(value)===value;
function array(raw:string|undefined):unknown[]|null{
  if(!raw||raw.length>32768)return null;
  try{const data:unknown=JSON.parse(raw);return Array.isArray(data)&&data.length<=50?data:null;}catch{return null;}
}
function validProvider(v:unknown):v is ProviderGrant{
  return isRecord(v)&&(v.provider==="tavily"||v.provider==="exa")&&ref(v.permissionRef)&&time(v.expiresAt)&&v.scope==="scheduled_search";
}
function validSource(v:unknown):v is SourceGrant{
  if(!isRecord(v)||typeof v.origin!=="string"||typeof v.pathPrefix!=="string"||
      v.pathPrefix.length>512||!v.pathPrefix.startsWith("/")||!v.pathPrefix.endsWith("/")||
      /[%?#\\]/.test(v.pathPrefix)||typeof v.allowQuery!=="boolean"||!ref(v.permissionRef)||!time(v.expiresAt)||v.scope!=="scheduled_read_store_display")return false;
  try{
    const url=checkedUrl(v.origin+v.pathPrefix);
    return url.protocol==="https:"&&url.origin===v.origin&&url.pathname===v.pathPrefix&&!url.search;
  }catch{return false;}
}
export function discoveryPermissions(env:Record<string,string|undefined>,trust:TrustPolicy){
  const providers=array(env.EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS);
  const sources=array(env.EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS);
  // A malformed or duplicate grant manifest fails closed as a whole.
  const p=providers?.every(validProvider)&&new Set(providers.map(v=>v.provider)).size===providers.length?providers:[];
  const s=sources?.every(validSource)&&new Set(sources.map(v=>v.origin+v.pathPrefix)).size===sources.length?sources:[];
  return {
    provider(name:PreferredSearchProvider,until:string){return p.find(v=>v.provider===name&&v.expiresAt>until)??null;},
    source(input:string,until:string):SourceGrant|null{
      try{
        if(canonicalUrl(input)!==input||!trusted(trust.sourceType(input)))return null;
        const url=checkedUrl(input);
        if(url.protocol!=="https:"||/%(?:2e|2f|5c|25)/i.test(url.pathname))return null;
        const matches=s.filter(v=>v.origin===url.origin&&url.pathname.startsWith(v.pathPrefix));
        // No ambiguous overlapping grants; narrowest explicit scope wins.
        const match=matches.sort((a,b)=>b.pathPrefix.length-a.pathPrefix.length)[0];
        return match&&match.expiresAt>until&&(!url.search||match.allowQuery)?match:null;
      }catch{return null;}
    },
    ready(until:string){return p.some(v=>v.expiresAt>until)&&s.some(v=>v.expiresAt>until&&trusted(trust.sourceType(v.origin+v.pathPrefix)));},
  };
}
export type DiscoveryPermissions=ReturnType<typeof discoveryPermissions>;
