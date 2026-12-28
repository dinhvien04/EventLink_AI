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
async function boundedJson(
  response: Response,
  provider: ProviderName,
): Promise<Record<string, unknown>> {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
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
    throw new RetrievalError(response.status === 402 || (provider === "tavily" && response.status === 432) ? "QUOTA" : "UNAVAILABLE");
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
        if (err instanceof RetrievalError) throw err;
        throw new RetrievalError(signal.aborted ? "TIMEOUT" : "UNAVAILABLE");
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
  if (env.SERPER_API_KEY?.trim())
    providers.push(serperAdapter(env.SERPER_API_KEY.trim(), fetcher));
  return providers;
}
