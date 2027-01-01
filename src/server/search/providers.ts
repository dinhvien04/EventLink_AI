import { checkedUrl } from "./reader.ts";
import { canonicalUrl } from "./url.ts";
import {
  isRecord,
  RetrievalError,
  safeText,
  type FetchLike,
  type ProviderName,
  type SearchHit,
  type SearchProvider,
  type SearchQuery,
} from "./types.ts";
const MAX_RESPONSE = 512_000;
async function errorBody(response: Response): Promise<string> {
  // Only inspect a bounded error prefix for known provider markers. Never log it.
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < 8192) {
      const {done, value} = await reader.read();
      if (done) break;
      const bounded = value.subarray(0, 8192 - size);
      chunks.push(bounded);
      size += bounded.byteLength;
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch { return ""; }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
async function boundedJson(
  response: Response,
  provider: ProviderName,
): Promise<Record<string, unknown>> {
  if (!response.ok) {
    const body = await errorBody(response);
    if (response.status === 429) {
      const raw = response.headers.get("retry-after");
      const seconds =
        raw && /^\d+$/.test(raw)
          ? Number(raw) * 1000
          : raw
            ? Date.parse(raw) - Date.now()
            : 60_000;
      throw new RetrievalError(
        "RATE_LIMIT",
        Number.isFinite(seconds)
          ? Math.min(86_400_000, Math.max(1000, seconds))
          : 60_000,
      );
    }
    const status = response.status;
    const code: RetrievalError["code"] =
      status === 401 || (provider === "exa" && status === 402 && /X402_PAYMENT_REQUIRED/i.test(body)) ? "AUTHENTICATION" :
      status === 403 || (provider === "tavily" && status === 432 && /disabled|deactivated|inactive|suspended/i.test(body)) ? "ACCESS_DENIED" :
      status === 400 || status === 422 ? "INVALID_REQUEST" :
      (status === 402 && provider === "exa") ||
      (provider === "tavily" && (status === 432 || status === 402) && /credit|quota|usage limit|plan limit/i.test(body)) ? "QUOTA" :
      status === 504 ? "TIMEOUT" : "UNAVAILABLE";
    // Fixed metadata only; no credentials, response body, URL or search terms.
    console.warn("search_provider_http_failure", { provider, status, code });
    throw new RetrievalError(code);
  }
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE) {
    await response.body?.cancel();
    throw new RetrievalError("INVALID_RESPONSE");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new RetrievalError("INVALID_RESPONSE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE) {
        await reader.cancel();
        throw new RetrievalError("INVALID_RESPONSE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    const result: unknown = JSON.parse(text);
    if (isRecord(result)) return result;
  } catch {
    /* safe error, no raw body */
  }
  throw new RetrievalError("INVALID_RESPONSE");
}
function normalize(
  items: unknown,
  provider: ProviderName,
  date: string,
  limit: number,
): SearchHit[] {
  if (!Array.isArray(items)) throw new RetrievalError("INVALID_RESPONSE");
  const seen = new Set<string>();
  const result: SearchHit[] = [];
  for (const item of items.slice(0, 20)) {
    if (!isRecord(item)) continue;
    const url = canonicalUrl(provider === "serper" ? item.link : item.url);
    const title = safeText(item.title, 250);
    if (!url || !title || seen.has(url)) continue;
    try { checkedUrl(url); } catch { continue; }
    const snippet = safeText(
      provider === "serper"
        ? item.snippet
        : provider === "tavily"
          ? item.content
          : Array.isArray(item.highlights)
            ? item.highlights.filter((x) => typeof x === "string").join(" ")
            : item.text,
      500,
    );
    seen.add(url);
    result.push({ url, title, snippet, provider, retrievedAt: date });
    if (result.length >= limit) break;
  }
  return result;
}
function makeProvider(
  name: ProviderName,
  apiKey: string,
  endpoint: string,
  makeBody: (q: SearchQuery) => object,
  dataKey: string,
  fetcher: FetchLike,
): SearchProvider {
  return {
    name,
    async search(query, signal) {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (name === "tavily") headers.Authorization = `Bearer ${apiKey}`;
      else headers["x-api-key"] = apiKey;
      try {
        const response = await fetcher(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(makeBody(query)),
          signal,
          redirect: "error",
          cache: "no-store",
        });
        return normalize(
          (await boundedJson(response,name))[dataKey],
          name,
          new Date().toISOString(),
          query.limit,
        );
      } catch (err) {
        if(signal.aborted || (err instanceof Error && ["AbortError","TimeoutError"].includes(err.name)))
          throw new RetrievalError("TIMEOUT");
        if (err instanceof RetrievalError) throw err;
        throw new RetrievalError("UNAVAILABLE");
      }
    },
  };
}
export function serperAdapter(
  key: string,
  fetcher: FetchLike = fetch,
): SearchProvider {
  return makeProvider(
    "serper",
    key,
    "https://google.serper.dev/search",
    (q) => ({ q: q.query, gl: "vn", hl: q.locale, num: Math.min(q.limit, 10) }),
    "organic",
    fetcher,
  );
}
export function tavilyAdapter(
  key: string,
  fetcher: FetchLike = fetch,
): SearchProvider {
  return makeProvider(
    "tavily",
    key,
    "https://api.tavily.com/search",
    (q) => ({
      query: q.query,
      search_depth: "basic",
      max_results: Math.min(q.limit, 10),
      topic: "general",
      include_answer: false,
      include_raw_content: false,
      include_images: false,
      auto_parameters: false,
      ...(q.country === "VN" ? { country: "vietnam" } : {}),
    }),
    "results",
    fetcher,
  );
}
export function exaAdapter(
  key: string,
  fetcher: FetchLike = fetch,
): SearchProvider {
  // No costly deep/agent search, contents extraction or livecrawl. Search results are discovery hints only.
  return makeProvider(
    "exa",
    key,
    "https://api.exa.ai/search",
    (q) => ({
      query: q.query,
      type: "lite",
      numResults: Math.min(q.limit, 10),
      ...(q.country === "VN" ? { userLocation: "VN" } : {}),
    }),
    "results",
    fetcher,
  );
}
export function configuredProviders(
  env: Record<string, string | undefined> = process.env,
  fetcher: FetchLike = fetch,
): SearchProvider[] {
  const providers: SearchProvider[] = [];
  if (env.TAVILY_API_KEY?.trim())
    providers.push(tavilyAdapter(env.TAVILY_API_KEY.trim(), fetcher));
  if (env.EXA_API_KEY?.trim())
    providers.push(exaAdapter(env.EXA_API_KEY.trim(), fetcher));
  // Runtime only uses the two explicitly budgeted providers.
  return providers;
}
