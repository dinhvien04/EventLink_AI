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
// All frontend requests share the current tab's workspace lifetime. Starting an
// explicitly confirmed deletion stops old requests and prevents new ones until
// the server replies. On success the lifetime stays sealed until a fresh page
// load; on failure existing rendered data and storage are not cleared.
let workspacePhase: "active" | "erasing" | "erased" = "active";
let workspaceGeneration = 0;
const activeRequests = new Set<AbortController>();
export const workspaceIsActive = () => workspacePhase === "active";
const workspaceInterrupted = () =>
  new ApiRequestError("WORKSPACE_INTERRUPTED", 0);

async function request<T>(
  path: string,
  validate: Validator<T>,
  init: RequestInit = {},
  timeoutMs = 30000,
  tracked = true,
): Promise<T> {
  if (tracked && !workspaceIsActive()) throw workspaceInterrupted();
  const generation = workspaceGeneration;
  if (!path.startsWith("/api/") || path.startsWith("//"))
    throw new ApiRequestError("BAD_REQUEST", 400);
  const controller = new AbortController();
  if (tracked) activeRequests.add(controller);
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
      if (controller.signal.aborted) throw new ApiRequestError("TIMEOUT", 0);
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
    if (tracked && generation !== workspaceGeneration)
      throw workspaceInterrupted();
    if (!isRecord(json) || json.ok !== true || !validate(json.data))
      throw new ApiRequestError("INVALID_RESPONSE", response.status);
    return (json as unknown as ApiResponse<T> & { ok: true }).data;
  } catch (error) {
    if (tracked && generation !== workspaceGeneration)
      throw workspaceInterrupted();
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(
      controller.signal.aborted ? "TIMEOUT" : "SERVICE_UNAVAILABLE",
      0,
    );
  } finally {
    activeRequests.delete(controller);
    clearTimeout(timer);
    init.signal?.removeEventListener("abort", abort);
  }
}
export function apiRequest<T>(
  path: string,
  validate: Validator<T>,
  init: RequestInit = {},
  timeoutMs = 30000,
): Promise<T> {
  return request(path, validate, init, timeoutMs);
}

/** Only this explicit action can bypass the ordinary-request gate. A 2xx
 * response alone is not a deletion confirmation. */
export async function eraseWorkspace(): Promise<void> {
  if (!workspaceIsActive()) throw workspaceInterrupted();
  workspacePhase = "erasing";
  workspaceGeneration++;
  for (const controller of activeRequests) controller.abort();
  try {
    await request(
      "/api/impact/workspace",
      (value): value is { deleted: true } =>
        isRecord(value) && value.deleted === true,
      { method: "DELETE", body: JSON.stringify({ consent: true }) },
      30000,
      false,
    );
    workspacePhase = "erased";
  } catch (error) {
    workspacePhase = "active";
    throw error;
  }
}
export const jsonBody = (value: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(value),
});
