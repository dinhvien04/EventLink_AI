import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { TtlCache } from "./cache.ts";
import { canonicalUrl, publicIPv4, publicUrl } from "./url.ts";
import { RetrievalError } from "./types.ts";
import type { RequestBudget } from "./limits.ts";
export interface Page {
  url: string;
  content: string;
  contentType: string;
  retrievedAt: string;
}
/** For durable corroboration, bind transport to one canonical source URL. */
export type PageReader = (
  url: string,
  budget: RequestBudget,
  requiredCanonicalUrl?: string,
  sourceSignal?: AbortSignal,
) => Promise<Page>;
export type ResolveIPv4 = (hostname: string) => Promise<string[]>;
interface RawResponse {
  status: number;
  location?: string;
  contentType: string;
  body: string;
}
const MAX_BYTES = 512_000;
const USER_AGENT = "EventLinkAI/1.0";
const RESTRICTED_PATH =
  /(?:^|\/)(?:login|log-in|signin|sign-in|account|admin|checkout|payment|captcha|private)(?:\/|$)/i;
const SENSITIVE_PARAM =
  /^(?:access_token|token|api_key|apikey|auth|session|sessionid|password|secret|signature|sig|code)$/i;
/** Validate a page URL without DNS/network I/O, including sensitive paths/params. */
export function checkedUrl(input: string): URL {
  const url = publicUrl(input);
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    throw new RetrievalError("UNSAFE_URL");
  }
  if (
    RESTRICTED_PATH.test(path) ||
    [...url.searchParams.keys()].some((k) => SENSITIVE_PARAM.test(k))
  )
    throw new RetrievalError("BLOCKED_SOURCE");
  return url;
}
export function validatedRedirect(
  from: URL,
  location: string,
  requiredCanonicalUrl?: string,
): URL {
  let target: URL;
  try {
    target = checkedUrl(new URL(location, from).href);
  } catch {
    throw new RetrievalError("UNSAFE_URL");
  }
  if (from.protocol === "https:" && target.protocol !== "https:")
    throw new RetrievalError("UNSAFE_URL");
  if (requiredCanonicalUrl !== undefined && canonicalUrl(target.href) !== requiredCanonicalUrl)
    throw new RetrievalError("BLOCKED_SOURCE");
  return target;
}
const defaultResolve: ResolveIPv4 = async (hostname) =>
  (await lookup(hostname, { family: 4, all: true })).map((a) => a.address);
async function resolvePublic(
  hostname: string,
  signal: AbortSignal,
  resolve: ResolveIPv4,
): Promise<string> {
  if (signal.aborted) throw new RetrievalError("TIMEOUT");
  let onAbort: () => void = () => {};
  try {
    const abort = new Promise<never>((_, reject) => {
      onAbort = () => reject(new RetrievalError("TIMEOUT"));
      signal.addEventListener("abort", onAbort, { once: true });
    });
    const addresses = await Promise.race([resolve(hostname), abort]);
    if (!addresses.length || addresses.some((a) => !publicIPv4(a)))
      throw new RetrievalError("UNSAFE_URL");
    return addresses[0];
  } catch (e) {
    if (e instanceof RetrievalError) throw e;
    throw new RetrievalError("UNAVAILABLE");
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
/** Pin DNS to a validated public IPv4. TLS still authenticates the original hostname. No proxy, cookies, credentials, or implicit redirects. */
async function pinnedRequest(
  url: URL,
  signal: AbortSignal,
  resolve: ResolveIPv4,
): Promise<RawResponse> {
  const address = await resolvePublic(url.hostname, signal, resolve);
  if (signal.aborted) throw new RetrievalError("TIMEOUT");
  return new Promise((resolveResponse, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        method: "GET",
        agent: false,
        family: 4,
        signal,
        lookup: (_hostname, _options, done) => done(null, address, 4),
        headers: {
          "User-Agent": USER_AGENT,
          Accept:
            "text/html, application/xhtml+xml, text/plain, application/ld+json, application/json",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = (res.headers["content-type"] ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if ((status >= 300 && status < 400) || status < 200 || status >= 300) {
          res.destroy();
          resolveResponse({
            status,
            location: res.headers.location,
            contentType,
            body: "",
          });
          return;
        }
        if (
          Number(res.headers["content-length"]) > MAX_BYTES ||
          (res.headers["content-encoding"] &&
            res.headers["content-encoding"] !== "identity") ||
          ![
            "text/html",
            "application/xhtml+xml",
            "text/plain",
            "application/json",
            "application/ld+json",
          ].includes(contentType)
        ) {
          res.destroy();
          reject(new RetrievalError("BLOCKED_SOURCE"));
          return;
        }
        const chunks: Buffer[] = [];
        let length = 0;
        res.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > MAX_BYTES) {
            res.destroy();
            reject(new RetrievalError("BLOCKED_SOURCE"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolveResponse({
            status,
            contentType,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
        res.on("error", () => reject(new RetrievalError("UNAVAILABLE")));
        res.on("aborted", () => reject(new RetrievalError("UNAVAILABLE")));
      },
    );
    req.on("error", () =>
      reject(new RetrievalError(signal.aborted ? "TIMEOUT" : "UNAVAILABLE")),
    );
    req.end();
  });
}
/** Longest-match Robots Exclusion Protocol rules for the specific bot, otherwise wildcard. */
export function robotsAllows(text: string, path: string): boolean {
  const groups: {
    agents: string[];
    rules: { allow: boolean; value: string }[];
  }[] = [];
  let group:
    | { agents: string[]; rules: { allow: boolean; value: string }[] }
    | undefined;
  let rulesStarted = false;
  for (const line of text.slice(0, MAX_BYTES).split(/\r?\n/)) {
    const match = line
      .split("#", 1)[0]
      .match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if (!match) continue;
    const name = match[1].toLowerCase(),
      value = match[2];
    if (name === "user-agent") {
      if (!group || rulesStarted) {
        group = { agents: [], rules: [] };
        groups.push(group);
        rulesStarted = false;
      }
      group.agents.push(value.toLowerCase());
    } else if (group) {
      rulesStarted = true;
      if (value) group.rules.push({ allow: name === "allow", value });
    }
  }
  const named = groups.filter((g) => g.agents.includes("eventlinkai"));
  const active = named.length
    ? named
    : groups.filter((g) => g.agents.includes("*"));
  let best = -1,
    allow = true;
  for (const rule of active.flatMap((g) => g.rules).slice(0, 2000)) {
    if (rule.value.length > 2048) continue;
    const terminal = rule.value.endsWith("$");
    const raw = terminal ? rule.value.slice(0, -1) : rule.value;
    // Linear substring matching avoids catastrophic regex backtracking on attacker-controlled patterns.
    const parts = raw.split("*");
    if (!path.startsWith(parts[0])) continue;
    let pos = parts[0].length,
      match = true;
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (i === parts.length - 1 && terminal && part) {
        const end = path.length - part.length;
        if (end < pos || !path.endsWith(part)) {
          match = false;
          break;
        }
        pos = path.length;
        continue;
      }
      const at = path.indexOf(part, pos);
      if (at < 0) {
        match = false;
        break;
      }
      pos = at + part.length;
    }
    if (!match || (terminal && !raw.endsWith("*") && pos !== path.length))
      continue;
    const score = raw.replace(/\*/g, "").length;
    if (score > best || (score === best && rule.allow)) {
      best = score;
      allow = rule.allow;
    }
  }
  return allow;
}
export function createPageReader(
  resolve: ResolveIPv4 = defaultResolve,
  transport: typeof pinnedRequest = pinnedRequest,
): PageReader {
  const robots = new TtlCache<string>(10 * 60_000, 128);
  // Concurrent same-origin search hits share one robots lookup per request,
  // including a denied/failed check. No cross-request sharing of abort signals.
  const pendingRobots = new WeakMap<RequestBudget, Map<string, Promise<string>>>();
  async function rulesFor(origin: string, budget: RequestBudget, signal: AbortSignal): Promise<string> {
    const cached = robots.get(origin);
    if (cached !== undefined) return cached;
    let pending = pendingRobots.get(budget);
    if (!pending) { pending = new Map(); pendingRobots.set(budget,pending); }
    let promise = pending.get(origin);
    if (!promise) {
      promise = (async () => {
        let target = new URL("/robots.txt",origin);
        for (let redirects=0; redirects<=1; redirects++) {
          budget.useRead();
          const r = await transport(target,signal,resolve);
          if (r.status >= 300 && r.status < 400 && redirects === 0 && r.location) {
            const next = validatedRedirect(target,r.location);
            // Do not treat another origin's robots as permission for this host.
            if (next.origin !== origin) throw new RetrievalError("BLOCKED_SOURCE");
            target = next; continue;
          }
          let rules: string;
          if (r.status === 404 || r.status === 410) rules = "";
          else if (r.status >= 200 && r.status < 300 && r.contentType === "text/plain") rules = r.body;
          else throw new RetrievalError("BLOCKED_SOURCE");
          robots.set(origin,rules);
          return rules;
        }
        throw new RetrievalError("BLOCKED_SOURCE");
      })();
      pending.set(origin,promise);
    }
    return promise;
  }
  return async (input, budget, requiredCanonicalUrl, sourceSignal) => {
    const signal = AbortSignal.any([budget.signal, sourceSignal ?? AbortSignal.timeout(8000)]);
    let url = checkedUrl(input);
    if (requiredCanonicalUrl !== undefined && canonicalUrl(url.href) !== requiredCanonicalUrl)
      throw new RetrievalError("BLOCKED_SOURCE");
    for (let redirects = 0; redirects <= 2; redirects++) {
      // Re-check every redirect target, including its robots policy and DNS, before dialing.
      const rules = await rulesFor(url.origin,budget,signal);
      if (!robotsAllows(rules, url.pathname + url.search))
        throw new RetrievalError("BLOCKED_SOURCE");
      budget.useRead();
      const r = await transport(url, signal, resolve);
      if (r.status >= 300 && r.status < 400) {
        if (!r.location || redirects === 2)
          throw new RetrievalError("BLOCKED_SOURCE");
        url = validatedRedirect(url, r.location, requiredCanonicalUrl);
        continue;
      }
      if (r.status === 429) throw new RetrievalError("RATE_LIMIT");
      if (r.status < 200 || r.status >= 300)
        throw new RetrievalError(
          r.status === 401 || r.status === 403
            ? "BLOCKED_SOURCE"
            : "UNAVAILABLE",
        );
      if (
        !r.body ||
        /^(?:\s*<!doctype html[^>]*>)?\s*<html[\s\S]{0,4000}\b(?:verify you are human|just a moment\.\.\.|captcha challenge|access denied)\b/i.test(
          r.body,
        ) ||
        /<input\b[^>]*type=["']?password\b/i.test(r.body)
      )
        throw new RetrievalError("BLOCKED_SOURCE");
      return {
        url: url.href,
        content: r.body,
        contentType: r.contentType,
        retrievedAt: new Date().toISOString(),
      };
    }
    throw new RetrievalError("BLOCKED_SOURCE");
  };
}

/** One concrete regional pilot; never interpret this as VN coverage. */
export const TICKETMASTER_LISTING_URL =
  "https://app.ticketmaster.com/discovery/v2/events.json?classificationName=music&countryCode=SG&size=12&sort=date%2Casc&source=ticketmaster";

let activeTicketmasterRead = false;
let lastTicketmasterStart = -Infinity;

/** Only the documented, fixed Discovery listing endpoint may receive this key.
 * Generic page readers still reject credentials and sensitive query parameters.
 * No redirects, robots/site scraping, retry or upstream error text. */
export async function readTicketmasterDiscovery(
  sourceUrl: string, key: string, budget: RequestBudget,
): Promise<Page> {
  const exact = TICKETMASTER_LISTING_URL;
  if (sourceUrl !== exact || !/^[A-Za-z0-9_-]{10,128}$/.test(key))
    throw new RetrievalError("BLOCKED_SOURCE");
  const url = checkedUrl(exact);
  url.searchParams.set("apikey", key);
  // Secondary process-local limit; the existing durable sync lease/quota
  // remains authoritative across instances. Never retry within the batch.
  if (activeTicketmasterRead || performance.now() - lastTicketmasterStart < 1000)
    throw new RetrievalError("RATE_LIMIT");
  budget.useRead();
  activeTicketmasterRead = true;
  lastTicketmasterStart = performance.now();
  let response: RawResponse;
  try { response = await pinnedRequest(url, budget.signal, defaultResolve); }
  finally { activeTicketmasterRead = false; }
  if (response.status === 429) throw new RetrievalError("RATE_LIMIT");
  if (response.status === 401 || response.status === 403 || (response.status >= 300 && response.status < 400))
    throw new RetrievalError("BLOCKED_SOURCE");
  if (response.status !== 200) throw new RetrievalError("UNAVAILABLE");
  if (response.contentType !== "application/json" || response.body.includes(key))
    throw new RetrievalError("INVALID_RESPONSE");
  return { url: exact, content: response.body, contentType: response.contentType, retrievedAt: new Date().toISOString() };
}
