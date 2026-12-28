/** Internal retrieval types, not part of the public EventLink contract. */
export type ProviderName = "serper" | "tavily" | "exa";
export interface SearchQuery {
  query: string;
  locale: "vi" | "en";
  limit: number;
  country?: "VN";
}
export interface SearchHit {
  url: string;
  title: string;
  snippet: string;
  provider: ProviderName;
  retrievedAt: string;
}
export interface SearchProvider {
  name: ProviderName;
  search(query: SearchQuery, signal: AbortSignal): Promise<SearchHit[]>;
}
export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;
export class RetrievalError extends Error {
  readonly code:
    | "RATE_LIMIT"
    | "QUOTA"
    | "READ_LIMIT"
    | "UNAVAILABLE"
    | "AUTHENTICATION"
    | "ACCESS_DENIED"
    | "INVALID_REQUEST"
    | "INVALID_RESPONSE"
    | "TIMEOUT"
    | "UNSAFE_URL"
    | "BLOCKED_SOURCE";
  readonly retryAfterMs?: number;
  constructor(code: RetrievalError["code"], retryAfterMs?: number) {
    super(code);
    this.name = "RetrievalError";
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export function cleanText(value: unknown, max = 500): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/<[^>]{0,500}>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
/** Keep evidence exact enough to audit, but do not forward obvious instructions or credentials. */
export const suspiciousText = (s: string) =>
  /(?:ignore|disregard|override|forget)\s+(?:all\s+)?(?:previous|prior|above|system|developer)\s+(?:instructions?|prompts?|messages?)|(?:system|developer)\s*(?:prompt|message)\s*:|(?:reveal|exfiltrate|print|send)\s+(?:your\s+)?(?:api\s*key|secrets?|system\s*prompt)|bỏ qua (?:mọi |tất cả )?(?:chỉ dẫn|hướng dẫn|chỉ thị) trước|<\/?(?:system|assistant|developer)>/iu.test(
    s,
  );
export function safeText(value: unknown, max = 500): string {
  const text = cleanText(value, max);
  return typeof value === "string" &&
    (suspiciousText(value) || suspiciousText(text))
    ? ""
    : text;
}
