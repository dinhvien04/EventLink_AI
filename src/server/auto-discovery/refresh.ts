import { vietnamDayStart } from "../../lib/event-lifecycle.ts";
import { rows, type WorkspaceDb } from "../db/client.ts";
import type { DiscoveryPermissions } from "./permissions.ts";
import { discoveryPlan, type DiscoveryTask } from "./plan.ts";

// Never use an indexed hit, registration URL or manual-only import as a
// scheduled seed. Registered concert URLs belong to the dedicated collector.
// Paused shows remain eligible for a new announcement until their date passes.
export async function staleSources(
  db: WorkspaceDb,
  at: string,
  through: string,
  permissions: DiscoveryPermissions,
) {
  const now = Date.parse(at);
  const candidates = await rows<{ url: string }>(
    db,
    `
 SELECT e.official_url AS url FROM workspace_events e
 WHERE e.official_url IS NOT NULL AND e.updated_at <= ? AND e.starts_at IS NOT NULL
 AND (e.ends_at > ? OR (e.ends_at IS NULL AND e.starts_at >= ?))
 AND NOT EXISTS (SELECT 1 FROM workspace_concert_sources s WHERE s.url=e.official_url)
 AND EXISTS (SELECT 1 FROM workspace_evidence v WHERE v.event_id=e.id
   AND v.url=e.official_url AND v.claim='event_identity'
   AND v.source_type IN ('official_organizer','authorized_seller') AND v.retrieved_at<=?)
 GROUP BY e.official_url ORDER BY MIN(e.updated_at),e.official_url LIMIT 512`,
    new Date(now - 86400000).toISOString(),
    at,
    new Date(vietnamDayStart(now)).toISOString(),
    at,
  );
  return candidates
    .map((x) => x.url)
    .filter((url) => permissions.source(url, through));
}

// Assign an exact URL to at most one shard per daily snapshot. An existing
// lease owns the recheck and retries. No new job type or request budget.
export function refreshTarget(task: DiscoveryTask, urls: readonly string[]) {
  const plan = discoveryPlan(task.day);
  const index = plan.findIndex((t) => t.key === task.key);
  if (index < 0 || index >= urls.length) return;
  const day = Math.floor(Date.parse(task.day + "T00:00:00Z") / 86400000);
  return urls[(day * plan.length + index) % urls.length];
}
