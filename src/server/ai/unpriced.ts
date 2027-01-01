import type {
  SearchEventsRequest,
  Evidence,
} from "../../contracts/eventlink.ts";
import type { WorkspaceDb } from "../db/client.ts";
import { catalogEnabled, queryCatalog } from "../db/catalog-search.ts";
import {
  isReviewedSecondaryScheduleUrl,
  manualCatalogTrust,
} from "../events/manual-catalog-trust.ts";
import type { TrustPolicy } from "../events/extraction.ts";
import { safeText } from "../search/types.ts";
import { withinDeadline } from "./deadline.ts";

// Optional, one bounded catalog read. Never widen the provider request, undo a
// free-only filter, send schedules to the model or add them to matched IDs.
export async function unpricedNote(
  db: WorkspaceDb,
  query: SearchEventsRequest,
  signal: AbortSignal,
  base?: TrustPolicy,
) {
  if (
    !catalogEnabled() ||
    signal.aborted ||
    !query.city ||
    !query.maxBudget ||
    query.freeOnly ||
    query.categories?.length !== 1 ||
    query.categories[0] !== "concert" ||
    query.keyword
  )
    return;
  const now = new Date().toISOString(),
    vi = query.locale !== "en";
  try {
    const page = await withinDeadline(
      AbortSignal.any([signal, AbortSignal.timeout(750)]),
      () =>
        queryCatalog(db, { ...query, maxBudget: undefined }, now, {
          trust: manualCatalogTrust(process.env, base),
          unpricedOnly: true,
        }),
    );
    const lines: string[] = [],
      evidence: Evidence[] = [];
    for (const event of page.events) {
      if (
        !event.startsAt ||
        event.offers.some((o) => o.priceMin !== null || o.priceMax !== null)
      )
        continue;
      const proof = event.evidence.find(
        (p) =>
          p.claim === "event_identity" &&
          (p.sourceType === "secondary"
            ? isReviewedSecondaryScheduleUrl(p.url) && !event.officialUrl
            : (p.sourceType === "official_organizer" ||
                p.sourceType === "authorized_seller") &&
              p.url === event.officialUrl),
      );
      const title = safeText(event.title, 140);
      if (!proof || !title || /[<>@]|https?:|www\.|\p{Cf}/iu.test(title))
        continue;
      const date = new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", {
        timeZone: "Asia/Ho_Chi_Minh",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(event.startsAt));
      const label =
        proof.sourceType === "secondary"
          ? vi
            ? " · nguồn thứ cấp"
            : " · secondary source"
          : "";
      lines.push("• " + title + " · " + date + " (UTC+7)" + label);
      evidence.push(proof);
      if (lines.length === 3) break;
    }
    if (lines.length)
      return {
        evidence,
        text: [
          vi
            ? "Lịch tham khảo chưa xác minh giá, không tính là phù hợp ngân sách. Chưa xác minh còn vé."
            : "Schedules with unknown prices, excluded from budget matches. Availability unverified.",
          ...lines,
        ].join("\n"),
      };
  } catch {
    // Optional read failure must not replace an earlier timeout or quota warning.
    return;
  }
}
