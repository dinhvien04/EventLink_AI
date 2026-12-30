import { reviewedScheduleUrls, reviewedSecondaryScheduleUrls } from "./reviewed-schedule-urls.ts";
import { canonicalUrl } from "../search/url.ts";
import { configuredTrust, type TrustPolicy } from "./extraction.ts";

// Cache only the validated policy, never schedules, prices or authority results.
// The raw override is part of the key so revocation takes effect on the next read.
let cached: {override: string | undefined; urls: ReadonlySet<string>} | undefined;
function manualUrls(env: Record<string,string|undefined>): ReadonlySet<string> {
  const override = env.EVENTLINK_MANUAL_CATALOG_URLS;
  if (!cached || cached.override !== override) {
    cached = {override, urls: parseManualUrls(override)};
  }
  return cached.urls;
}
function parseManualUrls(override: string | undefined): ReadonlySet<string> {
  try {
    const raw: unknown = override === undefined
      ? reviewedScheduleUrls : JSON.parse(override);
    if (Array.isArray(raw) && raw.length <= 200 &&
        raw.every(u => typeof u === "string" && u.startsWith("https://") && canonicalUrl(u) === u))
      return new Set(raw as string[]);
  } catch { /* invalid config fails closed */ }
  return new Set();
}
export function isManualScheduleUrl(url: string|null, env:Record<string,string|undefined>=process.env): boolean {
  const normalized = canonicalUrl(url);
  return !!normalized && manualUrls(env).has(normalized);
}
/** Secondary articles may support schedule display ONLY. Even an environment
 * override cannot upgrade a checked-in secondary URL to organizer authority. */
export function isReviewedSecondaryScheduleUrl(url:string|null,env:Record<string,string|undefined>=process.env):boolean {
  const normalized=canonicalUrl(url);
  return !!normalized&&reviewedSecondaryScheduleUrls.some(u=>u===normalized)&&manualUrls(env).has(normalized);
}
/** Exact reviewed public schedule URLs, scoped to catalog display and the guarded
 * importer. No provider, crawler, ticket, notification or planner trust. Override
 * the checked-in set with EVENTLINK_MANUAL_CATALOG_URLS=[] to revoke it. */
export function manualCatalogTrust(env:Record<string,string|undefined>=process.env,
  base:TrustPolicy=configuredTrust(env)):TrustPolicy {
  const urls = manualUrls(env);
  return {sourceType(url) {
    const normalized = canonicalUrl(url);
    return normalized && reviewedSecondaryScheduleUrls.some(u=>u===normalized) ? "unknown" : normalized && urls.has(normalized) ? "official_organizer" : base.sourceType(url);
  }};
}
