import { test } from "node:test";
import assert from "node:assert/strict";
import { smoke, target } from "../../scripts/smoke-preview.ts";

const preview = "https://eventlink-ai-qa-example.vercel.app";
const production = "https://eventlink-ai.vercel.app";
const event = (digit = "1") => ({
  id: "event_" + digit.repeat(24), title: "Fixture", startsAt: "2099-01-01T12:00:00Z", endsAt: null,
});
const ok = (data: unknown) => Response.json({ ok: true, data });
const page = (events: unknown[], nextCursor: string | null = null) => ok({ events, nextCursor });

test("requires a specific Preview or explicit production mode with canonical origin", () => {
  for (const input of ["", production, preview + "/map", preview + "?token=test", preview + "#hash",
    "https://token@eventlink-ai-qa.vercel.app", "http://eventlink-ai-qa.vercel.app",
    preview + ".example.org", "https://other.vercel.app", "https://localhost"]) {
    assert.throws(() => target(input));
  }
  assert.equal(target(preview + "/"), preview);
  assert.equal(target(production, true), production);
  assert.throws(() => target(preview, true));
});

type Mock = (url: URL, init: RequestInit) => Response;
async function run(override?: (url: URL) => Response | undefined) {
  const calls: string[] = [];
  const get: Mock = (url, init) => {
    calls.push(url.pathname + url.search);
    assert.equal(url.origin, preview);
    assert.equal(init.redirect, "manual");
    assert.equal(init.credentials, "omit");
    if (url.pathname === "/api/catalog/map") {
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(String(init.body)), { bbox: [101, 6, 118, 24], limit: 20 });
    } else assert.equal(init.method, "GET");
    const replacement = override?.(url);
    if (replacement) return replacement;
    if (url.pathname === "/api/catalog/events") {
      return url.searchParams.get("cursor") === "a+b/=?&" ? page([event("2")]) : page([event()], "a+b/=?&");
    }
    if (url.pathname === "/api/concerts") return ok({ items: [{event: event()}], nextCursor: null });
    if (url.pathname === "/api/catalog/map") return page([]);
    if (url.pathname === "/api/events/" + event().id) return ok({event: event()});
    if (url.pathname.startsWith("/api/")) throw Error("Unexpected API");
    return new Response('<title>EventLink AI</title><main id="main-content"><section id="catalog"></section></main>',
      {headers:{"content-type":"text/html"}});
  };
  const report = await smoke(preview, async (url, init) => get(url, init));
  return { ...report, calls };
}

test("checks real list IDs, detail, opaque pagination and optional empty map", async () => {
  const result = await run();
  assert.equal(result.status, "PASS");
  assert.ok(result.calls.includes("/api/catalog/events?limit=12"));
  assert.ok(result.calls.includes("/api/concerts?limit=6"));
  assert.ok(result.calls.includes("/events/" + event().id));
  assert.ok(result.calls.includes("/api/events/" + event().id));
  assert.ok(result.checks.some(x => x.name === "map" && x.state === "EMPTY"));
  assert.ok(result.checks.some(x => x.name === "catalog" && x.rows === 2));
});

for (const status of [302, 401, 403]) test("stops at protection " + status, async () => {
  const r = await run(() => new Response(null, {status,headers:{location:"https://vercel.com/sso-api?token=private"}}));
  assert.equal(r.status, "BLOCKED");
  assert.equal(r.calls.length, 1);
  assert.doesNotMatch(JSON.stringify(r), /private/);
});

const cases: [string, () => Response][] = [
  ["UNAVAILABLE", () => new Response("private", {status:503})],
  ["DISABLED", () => Response.json({ok:false,error:{code:"SERVICE_UNAVAILABLE",message:"Danh mục sự kiện chưa được kích hoạt."}},{status:503})],
  ["DATABASE_UNAVAILABLE", () => Response.json({ok:false,error:{code:"DATABASE_UNAVAILABLE"}},{status:503})],
  ["QUOTA", () => Response.json({ok:false,error:{code:"QUOTA_EXCEEDED"}},{status:429})],
  ["RATE_LIMIT", () => new Response(null, {status:429})],
  ["TIMEOUT", () => { throw new DOMException("private","TimeoutError"); }],
  ["TIMEOUT", () => new Response(null,{status:504})],
  ["EMPTY", () => page([])],
  ["EXPIRED", () => page([{...event(),endsAt:"2000-01-01T00:00:00Z"}])],
  ["INVALID", () => ok({events:[{id:"../assistant"}],nextCursor:null})],
  ["INVALID", () => new Response("<html>private</html>")],
  ["DUPLICATE", () => page([event(),event()])],
  ["CURSOR_LOOP", () => page([event()], "loop")],
  ["NETWORK", () => { throw Error("private"); }],
];
for (const [state, respond] of cases) test("catalog " + state, async () => {
  const r = await run(u => u.pathname === "/api/catalog/events" ? respond() : undefined);
  assert.equal(r.status, "FAIL");
  assert.equal(r.checks.find(x => x.name === "catalog")?.state, state);
  assert.doesNotMatch(JSON.stringify(r.checks), /private|loop|assistant\?/);
});
test("differentiate empty concerts from optional map outage and reject mismatched detail", async () => {
  const r = await run(u => u.pathname === "/api/catalog/map" ? new Response(null,{status:503}) : undefined);
  assert.equal(r.status, "PASS");
  assert.equal(r.checks.find(x => x.name === "map")?.state,"UNAVAILABLE");
  assert.equal((await run(u => u.pathname === "/api/concerts" ? ok({items:[],nextCursor:null}) : undefined)).status,"FAIL");
  assert.equal((await run(u => u.pathname.startsWith("/api/events/") ? ok({event:event("2")}) : undefined)).status,"FAIL");
});
