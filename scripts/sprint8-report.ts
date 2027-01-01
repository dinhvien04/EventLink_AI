/** Offline by default. No CLI URL, provider calls, PII, private tables or writes to a remote database. */
import { readFileSync, globSync } from "node:fs";
import {
  compareOccurrences,
  type Occurrence,
} from "../src/server/events/occurrence.ts";
import { isDiscoveryVisible } from "../src/lib/event-lifecycle.ts";
import { queryCatalog } from "../src/server/db/catalog-search.ts";
import { fromNeon } from "../src/server/db/neon.ts";
import { sql, type WorkspaceDb } from "../src/server/db/client.ts";
import { withinBudget } from "../src/server/events/budget.ts";
import { configuredLimits } from "../src/server/search/limits.ts";
import {
  TAVILY_MONTHLY_CAP,
  EXA_MONTHLY_CAP,
  SEARCH_MONTHLY_CAP,
  SEARCH_AUTOMATIC_CAP,
  SEARCH_INTERACTIVE_CAP,
  AUTO_DISCOVERY_BUCKET,
} from "../src/server/db/search-quota.ts";
import { audit, candidates } from "./review-holds.ts";
import { loadRelease } from "./dry-run-catalog.ts";
import { SqliteWorkspace } from "../tests/workspace/sqlite-adapter.ts";

// Count the public projection, including revoked grants, ticket freshness and
// paused occurrences, exactly as seen by clients. Mark a truncated scan.
export async function health(db: WorkspaceDb, now: string, maxPages = 100) {
  const active = new Set<string>(),
    concerts = new Set<string>(),
    priced = new Set<string>(),
    mapped = new Set<string>(),
    venues = new Set<string>();
  let truncated = false;
  for (const points of [false, true]) {
    let cursor: string | undefined;
    for (let i = 0; i < maxPages; i++) {
      const page = await queryCatalog(db, { locale: "vi" }, now, {
        limit: 20,
        cursor,
        map: points ? { bounds: [-180, -90, 180, 90] } : undefined,
      });
      for (const e of page.events) {
        if (points) {
          if (active.has(e.id)) {
            mapped.add(e.id);
            venues.add(JSON.stringify([e.venue, e.city]));
          }
          continue;
        }
        active.add(e.id);
        if (e.category === "concert") {
          concerts.add(e.id);
          if (e.offers.some((o) => withinBudget(e, o, Number.MAX_SAFE_INTEGER)))
            priced.add(e.id);
        }
      }
      cursor = page.nextCursor ?? undefined;
      if (!cursor) break;
    }
    if (cursor) truncated = true;
  }
  const prefix = "retrieval:provider-month",
    month = now.slice(0, 7) + "-01";
  const [quota, sources, sync, queue] = await db.batch([
    sql(
      "SELECT bucket,used FROM workspace_quota WHERE period=? AND bucket LIKE 'retrieval:provider-month%'",
      month,
    ),
    sql(
      "SELECT count(*) AS enabled,count(CASE WHEN failures>0 THEN 1 END) AS failing,max(last_success_at) AS latest_ok FROM workspace_concert_sources WHERE enabled=1",
    ),
    sql(
      "SELECT max(CASE WHEN status='success' THEN completed_at END) AS latest_success,count(CASE WHEN status='failed' THEN 1 END) AS failed,count(CASE WHEN status='partial' THEN 1 END) AS partial FROM workspace_concert_runs",
    ),
    sql(
      "SELECT status,count(*) AS jobs,max(finished_at) AS latest_finish FROM workspace_event_discovery_jobs GROUP BY status ORDER BY status",
    ),
  ]);
  const usage = new Map(quota.rows.map((r) => [r.bucket, Number(r.used)]));
  const used = (key: string) => usage.get(key) ?? 0;
  const remaining = (name: string, cap: number) =>
    used(prefix + ":refused:" + name) > 0
      ? 0
      : Math.max(0, cap - used(prefix + ":" + name));
  const total = Math.max(
    0,
    Math.min(SEARCH_MONTHLY_CAP, configuredLimits(process.env).callsPerMonth) -
      used(prefix),
  );
  const auto = used(AUTO_DISCOVERY_BUCKET);
  return {
    asOf: now,
    truncated,
    visible: active.size,
    concerts: concerts.size,
    concertsWithPrice: priced.size,
    mappedEvents: mapped.size,
    mappedVenues: venues.size,
    sources: sources.rows[0],
    collector: sync.rows[0],
    discovery: queue.rows,
    remainingLedger: {
      month,
      total,
      tavily: remaining("tavily", TAVILY_MONTHLY_CAP),
      exa: remaining("exa", EXA_MONTHLY_CAP),
      automatic: Math.min(total, Math.max(0, SEARCH_AUTOMATIC_CAP - auto)),
      interactive: Math.min(
        total,
        Math.max(0, SEARCH_INTERACTIVE_CAP - (used(prefix) - auto)),
      ),
    },
  };
}
// Archive decisions are historical, never an approval queue. Compare each
// raw occurrence independently so repeated IDs across rounds cannot merge.
export function archiveSummary(now: string, current = candidates()) {
  const files = globSync("docs/data/research/**/agent-*/events.json").sort();
  type Historical = Occurrence & {
    status: string;
    endsAt: string | null;
    candidateId: string;
  };
  return files.map((path) => {
    const { events } = JSON.parse(readFileSync(path, "utf8")) as {
      events: Historical[];
    };
    const status = new Map<string, number>();
    let expired = 0,
      missingStart = 0;
    const overlaps = [];
    for (const e of events) {
      status.set(e.status, (status.get(e.status) ?? 0) + 1);
      if (!e.startsAt) missingStart++;
      if (!isDiscoveryVisible(e, Date.parse(now))) expired++;
      for (const other of current) {
        const match = compareOccurrences(e, other);
        if (match.decision !== "DISTINCT")
          overlaps.push({
            id: e.candidateId,
            current: other.candidateId,
            decision: match.decision,
          });
      }
    }
    return {
      path,
      rows: events.length,
      status: Object.fromEntries(status),
      expired,
      missingStart,
      overlaps,
    };
  });
}
async function main() {
  const [mode = "--offline", asOf, ...extra] = process.argv.slice(2);
  if (extra.length) throw Error();
  if (
    mode === "--read-only" &&
    !asOf &&
    process.env.WORKSPACE_RUNTIME_DATABASE_URL
  ) {
    const db = fromNeon(process.env.WORKSPACE_RUNTIME_DATABASE_URL);
    console.log(
      JSON.stringify(await health(db, new Date().toISOString()), null, 2),
    );
    return;
  }
  if (mode !== "--offline") throw Error();
  const now = asOf ?? new Date().toISOString();
  if (new Date(now).toISOString() !== now) throw Error();
  const db = new SqliteWorkspace();
  try {
    const baseline = await loadRelease(db, now);
    const { evidence, ...hold } = audit(candidates(), Date.parse(now));
    const collisions = evidence
      .filter((x) => x.matches.length)
      .map((x) => ({ id: x.id, matches: x.matches }));
    const report = {
      mode: "offline release 01–07, no point approvals applied",
      baseline,
      catalog: await health(db, now),
      hold: { ...hold, collisions },
      archives: archiveSummary(now),
    };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
}
if (import.meta.main)
  main().catch(() => {
    console.error(
      "Report unavailable. Check mode, ISO date, reviewed registry, migrations and read privileges.",
    );
    process.exitCode = 1;
  });
