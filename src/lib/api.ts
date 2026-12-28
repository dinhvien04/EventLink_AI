import type { ApiResponse } from "../contracts/eventlink.ts";

export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message = "Request failed") {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
  }
}
export type Validator<T> = (value: unknown) => value is T;
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
export async function apiRequest<T>(
  path: string,
  validate: Validator<T>,
  init: RequestInit = {},
  timeoutMs = 30000,
): Promise<T> {
  if (!path.startsWith("/api/") || path.startsWith("//"))
    throw new ApiRequestError("BAD_REQUEST", 400);
  const controller = new AbortController();
  const abort = () => controller.abort(init.signal?.reason);
  init.signal?.addEventListener("abort", abort, { once: true });
  if (init.signal?.aborted) abort();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(path, {
      ...init,
      signal: controller.signal,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
    });
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new ApiRequestError(
        response.status === 429
          ? "RATE_LIMITED"
          : response.status === 504
            ? "TIMEOUT"
            : response.status === 404 || response.status >= 500
              ? "SERVICE_UNAVAILABLE"
              : "INVALID_RESPONSE",
        response.status,
      );
    }
    if (
      isRecord(json) &&
      json.ok === false &&
      isRecord(json.error) &&
      typeof json.error.code === "string"
    )
      throw new ApiRequestError(json.error.code, response.status);
    if (!response.ok)
      throw new ApiRequestError(
        response.status === 429
          ? "RATE_LIMITED"
          : response.status === 504
            ? "TIMEOUT"
            : response.status === 401
              ? "UNAUTHORIZED"
              : response.status === 403
                ? "FORBIDDEN"
                : response.status === 400
                  ? "BAD_REQUEST"
                  : "SERVICE_UNAVAILABLE",
        response.status,
      );
    if (!isRecord(json) || json.ok !== true || !validate(json.data))
      throw new ApiRequestError("INVALID_RESPONSE", response.status);
    return (json as unknown as ApiResponse<T> & { ok: true }).data;
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(
      controller.signal.aborted ? "TIMEOUT" : "SERVICE_UNAVAILABLE",
      0,
    );
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", abort);
  }
}
export const jsonBody = (value: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(value),
});
