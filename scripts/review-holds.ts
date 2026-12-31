/** Offline only. Writes a review report to stdout, never mutates the reviewed registry. */
import { readFileSync, globSync } from "node:fs";
import { compareOccurrences, type Occurrence } from "../src/server/events/occurrence.ts";
import { foldCatalog, provinceNames, matchesCatalogLocation } from "../src/lib/catalog-location.ts";
import { canonicalUrl } from "../src/server/search/url.ts";
import { eventLifecycle } from "../src/lib/event-lifecycle.ts";
import { importReviewedCatalog, type ReviewedCatalogItem } from "../src/server/db/catalog-import.ts";
import { SqliteWorkspace } from "../tests/workspace/sqlite-adapter.ts";
import { loadRelease } from "./dry-run-catalog.ts";

const read = (path: string) => JSON.parse(readFileSync(path,"utf8"));
const ictDay = (ms: number) => new Date(ms+25200000).toISOString().slice(0,10);
const validDay = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0,10) === d;
const utc = (s: string) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
export interface Candidate extends Occurrence {
  candidateId: string;
  localStartDate: string;
  localEndDate?: string | null;
  endsAt: string | null;
  sourceUrl: string;
  timezone: string;
  reviewStatus: string;
  provinceName?: string;
  occurrenceKey?: string;
  alsoChecked?: string[];
}

export function candidates(): Candidate[] {
  const old = read("docs/data/sprint5/events.json");
  const holds = read("docs/data/sprint6/hold.json");
  const concerts = read("docs/data/sprint6/concerts.json");
  const ready = read("docs/data/sprint6/ready-import.json");
  if (ready.version !== 1 || !Array.isArray(ready.items) || ready.items.length)
    throw Error("Reconcile existing Sprint 6 release before making a new queue");
  const index = new Map<string,Candidate & {sourceIds:string[]}>(
    old.events.map((e:Candidate)=>[e.candidateId,e]));
  const sources = new Map<string,string>(old.sources.map((s:{sourceId:string;url:string})=>[s.sourceId,s.url]));
  const rows:Candidate[] = holds.rows.map((d:{candidateId:string;sourceId:string;status:string})=>{
    const e = index.get(d.candidateId);
    if (!e?.sourceIds.includes(d.sourceId)) throw Error("Unmatched decision " + d.candidateId);
    return {...e,sourceUrl:sources.get(d.sourceId) ?? "",reviewStatus:d.status};
  });
  if (rows.length!==124 || index.size!==124 || concerts.records.length!==42) throw Error("Unexpected Sprint 6 baseline");
  rows.push(...concerts.records);
  if (new Set(rows.map(r=>r.candidateId)).size!==rows.length) throw Error("Duplicate candidate ID");
  return rows;
}

export function issues(r: Candidate, now: number) {
  const flags:string[]=[];
  for (const k of ["candidateId","title","venue","city","category"] as const)
    if (!r[k]?.trim()) flags.push("MISSING_"+k.toUpperCase());
  if (r.timezone!=="Asia/Ho_Chi_Minh") flags.push("TIMEZONE");
  if (!validDay(r.localStartDate) || (r.localEndDate!=null &&
      (!validDay(r.localEndDate) || r.localEndDate<r.localStartDate))) flags.push("INVALID_DAY");
  if (!r.startsAt) flags.push("MISSING_TIME");
  else if (!utc(r.startsAt) || ictDay(Date.parse(r.startsAt))!==r.localStartDate) flags.push("INVALID_START");
  if (r.endsAt!=null && (!utc(r.endsAt) || !r.startsAt || Date.parse(r.endsAt)<=Date.parse(r.startsAt) ||
      (r.localEndDate && ictDay(Date.parse(r.endsAt))!==r.localEndDate))) flags.push("INVALID_END");
  if (!r.sourceUrl) flags.push("MISSING_URL");
  else if (!canonicalUrl(r.sourceUrl)?.startsWith("https://")) flags.push("INVALID_URL");
  if (r.alsoChecked?.some(x=>!canonicalUrl(x)?.startsWith("https://"))) flags.push("INVALID_REFERENCE");
  const last = r.localEndDate || r.localStartDate;
  if ((r.endsAt && utc(r.endsAt) && Date.parse(r.endsAt)<=now) ||
      (!r.endsAt && validDay(last) && last<ictDay(now))) flags.push("EXPIRED");
  return flags;
}

function released() {
  return globSync("docs/data/research/nationwide-research*/release/catalog-batch-*.json").flatMap(file=>
    read(file).items.map(({event}:{event:Occurrence & {id:string}})=>({...event,candidateId:event.id}))) as
    (Occurrence & {candidateId:string})[];
}

export function audit(rows: Candidate[], now:number, prior = released()) {
  const count = (values:string[])=>Object.fromEntries([...new Set(values)].sort().map(k=>[k,values.filter(x=>x===k).length]));
  const evidence = rows.map((r,i)=>{
    const province = provinceNames.find(([p])=>matchesCatalogLocation(p,r.provinceName || r.city,"VN"))?.[0] || r.provinceName || "UNKNOWN";
    const flags = issues(r,now);
    const matches = [...prior,...rows.slice(0,i),...rows.slice(i+1)].flatMap(other=>{
      const match = compareOccurrences(r,other);
      return match.decision==="DISTINCT" ? [] : [{id:other.candidateId,...match}];
    });
    if (matches.length) flags.push("REVIEW_COLLISION");
    const need = ["RIGHTS_STORE_DISPLAY",...flags];
    if (r.reviewStatus==="HOLD_UNVERIFIED") need.push("VERIFY_SCHEDULE");
    return {id:r.candidateId,province,category:r.category,source:canonicalUrl(r.sourceUrl) ?
      new URL(r.sourceUrl).hostname.replace(/^www\./,"") : "UNKNOWN",status:r.reviewStatus,need,matches};
  });
  return {asOf:new Date(now).toISOString(),total:rows.length,prior:prior.length,
    status:count(evidence.map(x=>x.status)),province:count(evidence.map(x=>x.province)),
    category:count(evidence.map(x=>x.category)),source:count(evidence.map(x=>x.source)),
    need:count(evidence.flatMap(x=>x.need)),evidence};
}

export type Decision = {
  candidateId:string; rightsRef:string; expiresAt:string; verified:boolean;
  storeAllowed:boolean; displayAllowed:boolean; item:ReviewedCatalogItem;
};
type Approval = {reviewRef:string; decisions:Decision[]};

// Rehearse only pre-approved manifest items against the trusted disabled registry.
// Caller must supply the independently approved commit; no flag infers source rights.
export async function prepare(rows:Candidate[], now:string, approval:Approval, expectedRef:string) {
  const db = new SqliteWorkspace();
  try {
    await loadRelease(db,now);
    const items:ReviewedCatalogItem[]=[];
    const seen = new Set<string>();
    const existing = released();
    if (!approval.decisions.length || approval.decisions.length>12) throw Error("Expected 1–12 decisions");
    for (const d of approval.decisions) {
      const r=rows.find(x=>x.candidateId===d.candidateId);
      if (!r || seen.has(d.candidateId) || d.verified!==true || d.storeAllowed!==true || d.displayAllowed!==true ||
          !d.rightsRef?.trim() || !utc(d.expiresAt) || d.expiresAt<=now) throw Error("Missing review or rights");
      seen.add(d.candidateId);
      const e=d.item.event;
      if (e.category!==r.category || foldCatalog(e.title)!==foldCatalog(r.title) ||
          foldCatalog(e.city??"")!==foldCatalog(r.city??"") || !e.startsAt ||
          (r.startsAt && r.startsAt!==e.startsAt) || (r.venue && r.venue!==e.venue) ||
          (r.occurrenceKey && r.occurrenceKey!==d.item.occurrenceKey) ||
          issues({...r,...e,startsAt:e.startsAt,sourceUrl:e.officialUrl??"",timezone:e.timezone??""},Date.parse(now)).length ||
          !eventLifecycle(e,Date.parse(now)).visible) throw Error("Incomplete or inconsistent occurrence");
      if ([...existing,...rows.filter(other=>other!==r)].some(other=>compareOccurrences(e,other).decision!=="DISTINCT"))
        throw Error("Manual duplicate review required");
      items.push(d.item);
    }
    const manifest={version:1,reviewRef:approval.reviewRef,items};
    const result=await importReviewedCatalog(db,manifest,expectedRef,now,"insert-only");
    if(result.some(r=>r.status!=="imported")) throw Error("Already imported");
    return manifest;
  } finally { db.close(); }
}

if (import.meta.main) {
  const [at=new Date().toISOString(),file,expected,...extra]=process.argv.slice(2);
  if (!utc(at) || !!file!==!!expected || extra.length) throw Error("Expected UTC ISO time [approval.json approvedCommitURL]");
  const rows=candidates();
  const report=audit(rows,Date.parse(at));
  const approval:Approval | undefined = file ? read(file) : undefined;
  if (file && !approval) throw Error("Invalid approval");
  const release=approval ? await prepare(rows,at,approval,expected) : {version:1,items:[]};
  const promoted = new Set(approval?.decisions.map(d=>d.candidateId));
  const pending=report.evidence.filter(x=>!promoted.has(x.id));
  console.log(JSON.stringify({...report,evidence:pending,release,READY_IMPORT:[...promoted],remaining:pending.length},null,2));
}
