// Offline review artifact validation only. No fetch, environment reads, DB or importer.
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";

const fail = (message) => { throw new Error(message); };
const check = (condition, message) => { if (!condition) fail(message); };
const record = (value, keys, at) => {
  check(value !== null && typeof value === "object" && !Array.isArray(value), at + ": object required");
  check(Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)), at + ": unexpected/missing key");
};
const string = (value, at, max = 2000) => {
  check(typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max && !Array.from(value).some((char) => char.codePointAt(0) < 32 || char.codePointAt(0) === 127), at + ": invalid text");
};
const choice = (value, choices, at) => check(choices.includes(value), at + ": unsupported value");
const list = (value, max, at, min = 1) => check(Array.isArray(value) && value.length >= min && value.length <= max, at + ": invalid list size");
const distinct = (values, at) => check(new Set(values).size === values.length, at + ": duplicate");
const id = (value, at) => check(typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,119}$/.test(value), at + ": invalid review ID");
const regions = ["north", "central", "highlands", "south", "mekong"];
const roles = ["ORGANIZER_CANDIDATE", "SELLER_CANDIDATE", "PUBLIC_AUTHORITY", "SECONDARY"];
const kinds = ["EVENT_DETAIL", "DISCOVERY_LISTING", "CORROBORATION", "BOOKING_DETAIL"];
const isoDate = (value, at) => {
  check(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value), at + ": date required");
  const parsed = Date.parse(value + "T00:00:00Z");
  check(Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value, at + ": invalid calendar date");
};
const instant = (value, at) => {
  check(typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value, at + ": canonical UTC instant required");
};
function publicHttps(value, at) {
  string(value, at, 2048);
  check(!/[\s\\]/.test(value), at + ": unsafe URL");
  let url;
  try { url = new URL(value); } catch { fail(at + ": invalid URL"); }
  const host = url.hostname;
  check(url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
    host.includes(".") && !host.endsWith(".") && !isIP(host.replace(/^\[|\]$/g, "")) &&
    !/(?:^|\.)(?:localhost|local|internal|intranet|home|lan|corp|test|invalid|onion|example|arpa)$/i.test(host) &&
    !/%(?:2e|2f|5c|25)/i.test(url.pathname), at + ": HTTPS public-looking canonical URL required");
  check(![...url.searchParams.keys()].some((key) => /^(?:utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)), at + ": tracking parameter");
  url.searchParams.sort();
  check(url.href === value, at + ": non-canonical URL");
  // Pure syntax check, not DNS, SSRF safety, publisher ownership or source permission.
}
const fold = (value) => value.normalize("NFKC").toLocaleLowerCase("vi").replace(/\s+/g, " ").trim();

export function validateSourceReview(manifest) {
  record(manifest, ["schema","reviewDate","baseCommit","mode","approvalStatus","productionImportAllowed","crawlerAllowed","timezone","sources","candidates","holds"], "manifest");
  check(manifest.schema === "eventlink.source-review.v1" && manifest.mode === "MANUAL_REVIEW_ONLY" &&
    manifest.approvalStatus === "PENDING_OWNER_AND_PRINCIPAL" && manifest.productionImportAllowed === false &&
    manifest.crawlerAllowed === false && manifest.timezone === "Asia/Ho_Chi_Minh", "manifest: manual-only/unapproved required");
  isoDate(manifest.reviewDate, "reviewDate");
  check(typeof manifest.baseCommit === "string" && /^[a-f0-9]{40}$/.test(manifest.baseCommit), "baseCommit: SHA required");
  list(manifest.sources, 100, "sources");
  list(manifest.candidates, 100, "candidates");
  list(manifest.holds, 100, "holds");
  const byId = new Map();
  for (const source of manifest.sources) {
    record(source, ["id","url","publisher","roleCandidate","pageKind","indexAge","accessMethod","enabled","permissionStatus","permissionRef","policyUrl"], "source");
    id(source.id, "source.id");
    publicHttps(source.url, "source.url");
    string(source.publisher, "source.publisher");
    string(source.indexAge, "source.indexAge");
    choice(source.roleCandidate, roles, "source.roleCandidate");
    choice(source.pageKind, kinds, "source.pageKind");
    check(source.enabled === 0 && source.permissionStatus === "NOT_GRANTED" && source.permissionRef === null &&
      source.accessMethod === "WEB_INDEX_MANUAL_REVIEW", "source: must remain disabled, unapproved and manual");
    if (source.policyUrl !== null) publicHttps(source.policyUrl, "source.policyUrl");
    check(!byId.has(source.id), "source: duplicate ID");
    byId.set(source.id, source);
  }
  distinct(manifest.sources.map((source) => source.url), "sources URLs");
  const used = new Set();
  const referencedCandidateSources = new Set();
  const occurrences = [];
  for (const candidate of manifest.candidates) {
    record(candidate, ["id","sourceId","title","category","region","city","country","venue","organizer","artistsPublished","schedule","ticket","evidence","limitations"], "candidate");
    id(candidate.id, "candidate.id");
    const source = byId.get(candidate.sourceId);
    check(source && source.pageKind === "EVENT_DETAIL" && source.roleCandidate !== "SECONDARY", "candidate: event detail source required");
    check(!referencedCandidateSources.has(candidate.sourceId), "candidate: ambiguous multiple occurrences on one source");
    referencedCandidateSources.add(candidate.sourceId);
    used.add(candidate.sourceId);
    for (const key of ["title","city","venue","limitations"]) string(candidate[key], "candidate." + key);
    if (candidate.organizer !== null) string(candidate.organizer, "candidate.organizer");
    choice(candidate.category, ["concert", "culture"], "candidate.category");
    choice(candidate.region, regions, "candidate.region");
    check(candidate.country === "VN", "candidate: Vietnam only");
    list(candidate.artistsPublished, 20, "artistsPublished", 0);
    candidate.artistsPublished.forEach((name) => string(name, "artist", 120));
    distinct(candidate.artistsPublished.map(fold), "artistsPublished");
    const { schedule, ticket } = candidate;
    record(schedule, ["localDate","localTime","timeKind","startsAt","endsAt"], "schedule");
    isoDate(schedule.localDate, "schedule.localDate");
    check(schedule.localDate >= manifest.reviewDate, "schedule: occurrence predates review");
    check(typeof schedule.localTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.localTime), "schedule: precise local time required");
    instant(schedule.startsAt, "schedule.startsAt");
    check(new Date(schedule.localDate + "T" + schedule.localTime + ":00+07:00").toISOString() === schedule.startsAt, "schedule: ICT/UTC mismatch");
    choice(schedule.timeKind, ["PERFORMANCE_START","ADMISSION_START"], "schedule.timeKind");
    if (schedule.endsAt !== null) {
      instant(schedule.endsAt, "schedule.endsAt");
      check(schedule.endsAt > schedule.startsAt, "schedule: invalid interval");
    }
    occurrences.push(JSON.stringify([fold(candidate.title), schedule.startsAt, fold(candidate.city), fold(candidate.venue)]));
    record(ticket, ["kind","sourceId","advertisedPriceVnd","availability","onSaleAt","note"], "ticket");
    choice(ticket.kind, ["LISTED_PAID","BOOKING_CHANNEL_PUBLISHED","FREE_ADMISSION_PUBLISHED","NOT_CONFIRMED"], "ticket.kind");
    check(ticket.availability === "UNKNOWN" && ticket.onSaleAt === null, "ticket: no live availability or precise sale-start assertion");
    string(ticket.note, "ticket.note");
    if (ticket.kind === "NOT_CONFIRMED") check(ticket.sourceId === null, "ticket: no unverified booking source");
    else check(ticket.sourceId === candidate.sourceId && ["ORGANIZER_CANDIDATE","SELLER_CANDIDATE"].includes(source.roleCandidate), "ticket: direct first-party/seller candidate source required");
    if (ticket.kind === "LISTED_PAID" || ticket.kind === "FREE_ADMISSION_PUBLISHED") {
      const price = ticket.advertisedPriceVnd;
      record(price, ["min","max"], "ticket.advertisedPriceVnd");
      check(Number.isSafeInteger(price.min) && Number.isSafeInteger(price.max) && price.max >= price.min, "ticket: invalid VND interval");
      check(ticket.kind === "LISTED_PAID" ? price.min > 0 : price.min === 0 && price.max === 0, "ticket: price/admission mismatch");
      if (ticket.kind === "FREE_ADMISSION_PUBLISHED") check(source.roleCandidate === "ORGANIZER_CANDIDATE", "ticket: free admission requires explicit organizer candidate");
    } else check(ticket.advertisedPriceVnd === null, "ticket: no unsupported price");
    list(candidate.evidence, 10, "evidence");
    const claims = [];
    for (const proof of candidate.evidence) {
      record(proof, ["sourceId","claim","summary"], "evidence");
      check(proof.sourceId === candidate.sourceId, "evidence: unmatched event-detail source");
      choice(proof.claim, ["identity_schedule_venue","artists","ticket_channel"], "evidence.claim");
      string(proof.summary, "evidence.summary");
      claims.push(proof.claim);
    }
    distinct(claims, "evidence.claim");
    check(claims.includes("identity_schedule_venue"), "evidence: identity/schedule/venue proof required");
    check(candidate.artistsPublished.length === 0 || claims.includes("artists"), "evidence: artist proof required");
    check(ticket.kind === "NOT_CONFIRMED" ? !claims.includes("ticket_channel") : claims.includes("ticket_channel"), "evidence: ticket proof mismatch");
  }
  distinct(occurrences, "candidate occurrences");
  for (const hold of manifest.holds) {
    record(hold, ["id","title","region","city","sourceIds","decision","publishedFacts","nextReview"], "hold");
    id(hold.id, "hold.id");
    for (const key of ["title","city","publishedFacts","nextReview"]) string(hold[key], "hold." + key);
    choice(hold.region, regions, "hold.region");
    check(hold.decision === "HOLD", "hold: must remain quarantined");
    list(hold.sourceIds, 10, "hold.sourceIds");
    distinct(hold.sourceIds, "hold.sourceIds");
    for (const sourceId of hold.sourceIds) {
      check(byId.has(sourceId) && !referencedCandidateSources.has(sourceId), "hold: unknown or candidate source");
      used.add(sourceId);
    }
  }
  distinct([...manifest.candidates, ...manifest.holds].map((row) => row.id), "review IDs");
  check(used.size === byId.size, "sources: unused source");
  return {
    sources: byId.size, detailCandidates: manifest.candidates.length, holds: manifest.holds.length,
    regions: [...new Set([...manifest.candidates, ...manifest.holds].map((row) => row.region))].sort(),
    enabledSources: 0, verifiedLiveAvailability: 0, approvedSources: 0,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) fail("Usage: node scripts/validate-source-review.mjs <review.json>");
    const manifest = JSON.parse(readFileSync(process.argv[2], "utf8"));
    console.log(JSON.stringify(validateSourceReview(manifest), null, 2));
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 1;
  }
}
