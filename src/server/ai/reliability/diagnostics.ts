import { WorkspaceError } from "../../db/client.ts";
import { InputError } from "../../events/validation.ts";
import { RetrievalError } from "../../search/types.ts";

const statuses = {
  INVALID_ARGUMENTS:400, TOOL_NOT_ALLOWED:403, TOOL_UNAVAILABLE:503,
  DATABASE_UNAVAILABLE:503, CATALOG_UNAVAILABLE:503, PROVIDER_UNAVAILABLE:503,
  RATE_LIMITED:429, TIMEOUT:504, EMPTY_RESULT:200, NO_VERIFIABLE_EVENT_FOUND:200,
} as const;
export type Reason = keyof typeof statuses;
export function classify(error:unknown, fallback:Reason="TOOL_UNAVAILABLE"):Reason {
  if (error instanceof InputError || error instanceof SyntaxError) return "INVALID_ARGUMENTS";
  if (error instanceof Error && ["TimeoutError","AbortError"].includes(error.name)) return "TIMEOUT";
  if (error instanceof RetrievalError) {
    if (error.code==="TIMEOUT") return "TIMEOUT";
    if (["RATE_LIMIT","QUOTA","READ_LIMIT"].includes(error.code)) return "RATE_LIMITED";
    if (["UNSAFE_URL","BLOCKED_SOURCE","ACCESS_DENIED"].includes(error.code)) return "TOOL_NOT_ALLOWED";
    if (error.code==="INVALID_REQUEST") return "INVALID_ARGUMENTS";
    return "PROVIDER_UNAVAILABLE";
  }
  if (error instanceof WorkspaceError) {
    if (error.status===429) return "RATE_LIMITED";
    if (error.status===504 || error.code==="TIMEOUT") return "TIMEOUT";
    if (error.code==="WORKSPACE_UNAVAILABLE") return "DATABASE_UNAVAILABLE";
    if (error.code==="TOOL_NOT_ALLOWED" || error.status===403) return "TOOL_NOT_ALLOWED";
    if (error.status>=400 && error.status<500) return "INVALID_ARGUMENTS";
    if (error.code==="CATALOG_UNAVAILABLE") return "CATALOG_UNAVAILABLE";
    if (error.code==="SERVICE_UNAVAILABLE" || error.code==="INVALID_RESPONSE") return "PROVIDER_UNAVAILABLE";
  }
  return fallback;
}

export function emptyReason(warnings:string[]):Reason {
  if (warnings.some(w=>w.endsWith("_TIMEOUT"))) return "TIMEOUT";
  if (warnings.some(w=>w!=="TAVILY_QUOTA" && /_(RATE_LIMIT|QUOTA|READ_LIMIT)$/.test(w))) return "RATE_LIMITED";
  if (warnings.some(w=>["SEARCH_UNAVAILABLE","NO_SEARCH_PROVIDER_CONFIGURED","CATALOG_PROVIDER_UNAVAILABLE"].includes(w)))
    return "PROVIDER_UNAVAILABLE";
  if (warnings.includes("SEARCH_NO_RESULTS")) return "EMPTY_RESULT";
  return warnings.includes("NO_VERIFIABLE_EVENT_FOUND") ? "NO_VERIFIABLE_EVENT_FOUND" : "EMPTY_RESULT";
}

// Names supplied by a model are never safe metadata until matched against the registry.
export function diagnostics(names:ReadonlySet<string>) {
  return (name:string,errorCode:Reason,started:number,fallbackUsed=false) => {
    const status=statuses[errorCode];
    const meta={stage:"tool",tool:names.has(name)?name:"unknown_tool",status,errorCode,
      durationMs:Math.max(0,Math.round(performance.now()-started)),fallbackUsed};
    if(status===200) console.info("assistant_tool_result",meta);
    else console.warn("assistant_failure",meta);
  };
}
