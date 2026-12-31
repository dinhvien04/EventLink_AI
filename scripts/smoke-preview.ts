// Node 24. Only fixed, public reads. Never print URLs, headers, IDs, cursors or response bodies.
import { isDiscoveryVisible } from "../src/lib/event-lifecycle.ts";
import { venuePoint } from "../src/lib/event-map.ts";
import { isEvent } from "../src/lib/validate.ts";

const production = "https://eventlink-ai.vercel.app";
export function target(input: string, live = false) {
  const url = new URL(input);
  if ((input !== url.origin && input !== url.origin + "/") ||
    !(live ? url.origin === production : /^https:\/\/eventlink-(?:ai-[a-z0-9-]+|[a-z0-9]{9}-dinhvien04s-projects)\.vercel\.app$/.test(url.origin))) {
    throw Error("Unsupported deployment");
  }
  return url.origin;
}

type Requester = (url: URL, init: RequestInit) => Promise<Response>;
type Check = {
  name: string; state: string; http?: number; rows?: number; pages?: number;
  staleSnapshot?: boolean; expired?: number;
};
const routes = [
  ["home", "/"], ["concertsPage", "/concerts"], ["calendar", "/concerts/calendar"],
  ["mapPage", "/map"], ["assistant", "/assistant"], ["watchlist", "/watchlist"],
  ["budget", "/planner"], ["impact", "/impact"],
] as const;
const record = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);

function problem(response: Response, payload: unknown) {
  const err = record(payload) && record(payload.error) ? payload.error : {};
  const status = response.status;
  if (status === 401 || status === 403 ||
    (status >= 300 && status < 400 && /^https:\/\/vercel\.com\/sso/.test(response.headers.get("location") ?? ""))) return "PROTECTED";
  if (status >= 300 && status < 400) return "REDIRECT";
  if (status === 408 || status === 504 || err.code === "TIMEOUT") return "TIMEOUT";
  if (err.code === "QUOTA_EXCEEDED") return "QUOTA";
  if (status === 429 || err.code === "RATE_LIMITED") return "RATE_LIMIT";
  if (err.code === "DATABASE_UNAVAILABLE") return "DATABASE_UNAVAILABLE";
  if (err.code === "API_DISABLED" || err.message === "Danh mục sự kiện chưa được kích hoạt.") return "DISABLED";
  if (status === 503) return "UNAVAILABLE";
  if (status !== 200) return "HTTP_ERROR";
  return "INVALID";
}

export async function smoke(input: string, request: Requester = fetch, live = false) {
  const origin = target(input, live);
  const checks: Check[] = [];
  let protectedSite = false;
  async function read(check: Check, path: string, body?: object) {
    try {
      const response = await request(new URL(path, origin), {
        method: body ? "POST" : "GET", credentials: "omit", redirect: "manual",
        signal: AbortSignal.timeout(30000),
        ...(body && {headers: {origin, "Content-Type": "application/json"}, body: JSON.stringify(body)}),
      });
      check.http = response.status;
      const api = path.startsWith("/api/");
      const raw = await response.text();
      let payload: unknown;
      if (api) {
        try { payload = JSON.parse(raw); } catch { /* non-JSON error or invalid response */ }
      }
      if (response.status === 200) {
        if (!api && response.headers.get("content-type")?.includes("text/html") &&
          /<main\b/i.test(raw) && raw.includes("EventLink")) return raw;
        if (api && record(payload) && payload.ok === true && record(payload.data)) return payload.data;
      }
      check.state = problem(response, payload);
      if (check.state === "PROTECTED") protectedSite = true;
    } catch (e) {
      check.state = e instanceof Error && ["TimeoutError", "AbortError"].includes(e.name) ? "TIMEOUT" : "NETWORK";
    }
  }
  async function html(name: string, path: string) {
    const check = {name, state: "INVALID"};
    checks.push(check);
    const text = await read(check, path);
    if (typeof text !== "string") return;
    check.state = "OK";
    if (name === "home") checks.push({name:"discover", state:text.includes('id="catalog"') ? "OK" : "INVALID"});
  }

  // Follow one opaque continuation per API. No personal coordinates or external retrieval.
  const ids = new Set<string>();
  async function listing(name: "catalog" | "concerts" | "map") {
    const check: Check = {name, state:"INVALID", pages:0, rows:0, expired:0};
    checks.push(check);
    const unique = new Set<string>();
    const limit = name === "map" ? 20 : name === "concerts" ? 6 : 12;
    let cursor: string | undefined;
    for (let i = 0; i < 2; i++) {
      const query = new URLSearchParams({limit:String(limit)});
      if (cursor) query.set("cursor",cursor);
      const data = name === "map"
        ? await read(check, "/api/catalog/map", {bbox:[101,6,118,24],limit,cursor})
        : await read(check, (name === "catalog" ? "/api/catalog/events?" : "/api/concerts?") + query);
      if (!record(data)) return;
      const list = name === "concerts" ? data.items : data.events;
      if (!Array.isArray(list) || list.length > limit) return;
      const next = data.nextCursor;
      if (next !== null && (typeof next !== "string" || !next.trim() || next.length > 2048)) return;
      if (cursor && next === cursor) { check.state = "CURSOR_LOOP"; return; }
      check.pages = i + 1;
      if (record(data.freshness) && data.freshness.stale === true) check.staleSnapshot = true;
      for (const item of list) {
        const event = name === "concerts" && record(item) ? item.event : item;
        if (!isEvent(event) || !/^event_[0-9a-f]{24}$/.test(event.id) || !event.title.trim()) return;
        if (unique.has(event.id)) { check.state = "DUPLICATE"; return; }
        unique.add(event.id);
        check.rows = unique.size;
        if (name === "map" && !venuePoint(event, Date.now())) return;
        if (name !== "map" && unique.size === 1) ids.add(event.id);
        const {startsAt, endsAt} = event;
        if (!(startsAt === null || typeof startsAt === "string" && Number.isFinite(Date.parse(startsAt))) ||
            !(endsAt === null || typeof endsAt === "string" && Number.isFinite(Date.parse(endsAt)))) return;
        if (!isDiscoveryVisible({startsAt, endsAt}, Date.now())) check.expired = (check.expired ?? 0) + 1;
      }
      if (!next) break;
      cursor = next;
    }
    check.state = !unique.size ? "EMPTY" : check.expired === unique.size ? "EXPIRED" :
      check.expired ? "PARTLY_EXPIRED" : "DATA";
  }
  await html("home","/");
  if (!protectedSite && checks[0].state === "OK") {
    for (let i = 1; i < routes.length && !protectedSite; i += 3) {
      await Promise.all(routes.slice(i,i+3).map(([name,path]) => html(name,path)));
    }
    for (const key of ["catalog","concerts","map"] as const) {
      if (!protectedSite) await listing(key);
    }
    for (const id of ids) {
      if (protectedSite) break;
      const check = {name:"detailApi",state:"INVALID"};
      checks.push(check);
      const data = await read(check,"/api/events/" + id);
      if (record(data) && isEvent(data.event) && data.event.id === id) check.state = "OK";
      if (!protectedSite) await html("detailPage","/events/" + id);
    }
    if (!ids.size && !protectedSite) checks.push({name:"detail",state:"NO_ID"});
  }
  const failed = checks.some(c => !["OK","DATA"].includes(c.state) &&
    !(c.name === "map" && ["UNAVAILABLE","DISABLED","EMPTY"].includes(c.state)));
  const mapReady = checks.some(c => c.name === "map" && c.state === "DATA");
  return {status:protectedSite ? "BLOCKED" : failed ? "FAIL" : "PASS", mapReady, checks};
}

if (import.meta.main) {
  const [url, flag, ...extra] = process.argv.slice(2);
  try {
    if (extra.length || flag !== undefined && flag !== "--production") throw Error();
    const report = await smoke(url, fetch, flag === "--production");
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.status === "PASS" ? 0 : report.status === "BLOCKED" ? 2 : 1;
  } catch {
    console.error("Provide an explicit EventLink Preview origin, or the production origin with --production.");
    process.exitCode = 2;
  }
}
