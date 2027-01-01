// The browser waits for the server's deadline plus transport and JSON decoding.
// Live discovery has its own smaller slice, leaving time for storage and presentation.
export const ASSISTANT_SERVER_MS = 24_000;
export const ASSISTANT_CLIENT_MS = ASSISTANT_SERVER_MS + 2_000;
export const ASSISTANT_CATALOG_MS = 3_000;
export const ASSISTANT_DISCOVERY_MS = 8_000;
export const ASSISTANT_SOURCE_MS = 2_000;

export function searchIssue(warnings: readonly string[]) {
  if (warnings.some(w => w === "ASSISTANT_DEADLINE_REACHED" || /(^|_)TIMEOUT$/.test(w))) return "timeout";
  if (warnings.some(w => w !== "TAVILY_QUOTA" && /(^|_)(UNAVAILABLE|RATE_LIMITED|RATE_LIMIT|QUOTA|BLOCKED_SOURCE|ACCESS_DENIED|AUTHENTICATION|INVALID_RESPONSE)$/.test(w)
      || w === "NO_SEARCH_PROVIDER_CONFIGURED" || w === "TAVILY_PRIMARY_NOT_EXHAUSTED")) return "unavailable";
  if (warnings.some(w => ["SOURCE_READ_LIMIT","SOURCE_VERIFICATION_INCOMPLETE","CATALOG_SCAN_INCOMPLETE"].includes(w))) return "partial";
  return undefined;
}

export function searchNotice(issue: ReturnType<typeof searchIssue>, vi: boolean) {
  if (issue === "timeout") return vi
    ? "Một số nguồn chưa phản hồi kịp. Bạn có thể thử lại sau."
    : "Some sources timed out. Please try again later.";
  if (issue === "unavailable") return vi
    ? "Một số nguồn đang gián đoạn. Bạn có thể thử lại sau."
    : "Some sources are unavailable. Please try again later.";
  if (issue === "partial") return vi ? "Chưa kiểm tra được hết các nguồn." : "Some sources could not be checked.";
  return "";
}
