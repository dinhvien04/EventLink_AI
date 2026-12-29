import type { ApiResponse, ApiErrorCode } from "../../contracts/eventlink.ts";
import { RetrievalError } from "../search/types.ts";
import { getCatalogEvent } from "../db/catalog.ts";
import {
  getWorkspaceDb,
  WorkspaceError,
  type WorkspaceDb,
  type Statement,
} from "../db/client.ts";
import { createWorkspaceEventGateway } from "../db/event-gateway.ts";
import { configuredTrust, type TrustPolicy } from "./extraction.ts";
import { manualCatalogTrust } from "./manual-catalog-trust.ts";
import { eventService, type EventService } from "./service.ts";
import {
  InputError,
  parseSearch,
  parseVerify,
  parseEventId,
} from "./validation.ts";
import { publicCatalogEvent } from "./catalog-view.ts";
const MAX_BODY = 16_384;
async function requestJson(req: Request): Promise<unknown> {
  if (
    !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")
  )
    throw new InputError("Expected application/json.");
  if (Number(req.headers.get("content-length")) > MAX_BODY)
    throw new InputError("Request is too large.");
  const reader = req.body?.getReader();
  if (!reader) throw new InputError("Missing JSON body.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        throw new InputError("Request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new InputError("Invalid JSON body.");
  }
}
function response<T>(data: ApiResponse<T>, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(status === 429
        ? {
            "Retry-After":
              !data.ok && data.error.code === "QUOTA_EXCEEDED" ? "3600" : "60",
          }
        : {}),
    },
  });
}
function failure(err: unknown): Response {
  let status = 500,
    code: ApiErrorCode = "INTERNAL_ERROR",
    message = "Unable to process event request.";
  if (err instanceof InputError) {
    status = 400;
    code = "BAD_REQUEST";
    message = err.message;
  } else if (err instanceof WorkspaceError) {
    if (err.code === "QUOTA_EXCEEDED" || err.status === 429) {
      status = 429;
      code = err.code === "RATE_LIMITED" ? "RATE_LIMITED" : "QUOTA_EXCEEDED";
      message = "Event retrieval budget reached.";
    } else if (err.code === "WORKSPACE_UNAVAILABLE" || err.status >= 500) {
      status = 503;
      code = "SERVICE_UNAVAILABLE";
      message = "Persistent event storage is temporarily unavailable.";
    } else if (err.status === 404) {
      status = 404;
      code = "NOT_FOUND";
      message = "Event or requested offer is not in the catalog.";
    } else if (err.status === 400) {
      status = 400;
      code = "BAD_REQUEST";
      message = "Invalid event or source reference.";
    }
  } else if (err instanceof RetrievalError) {
    switch (err.code) {
      case "RATE_LIMIT":
        status = 429;
        code = "RATE_LIMITED";
        message = "Event request rate limit reached.";
        break;
      case "QUOTA":
        status = 429;
        code = "QUOTA_EXCEEDED";
        message = "Event retrieval budget reached.";
        break;
      case "TIMEOUT":
        status = 504;
        code = "TIMEOUT";
        message = "Event retrieval timed out.";
        break;
      case "UNSAFE_URL":
      case "BLOCKED_SOURCE":
        status = 400;
        code = "BAD_REQUEST";
        message = "Source is not permitted for retrieval.";
        break;
      default:
        status = 503;
        code = "SERVICE_UNAVAILABLE";
        message = "Event retrieval is temporarily unavailable.";
    }
  }
  return response({ ok: false, error: { code, message } }, status);
}
interface EventControllerOptions {
  db?: () => WorkspaceDb;
  service?: EventService;
  clock?: () => string;
  catalogFirst?: boolean;
  catalogTrust?: TrustPolicy;
}
const storageUnavailable = () =>
  new WorkspaceError(
    "WORKSPACE_UNAVAILABLE",
    "Persistent event storage is temporarily unavailable.",
    503,
  );
const safeAdapters = new WeakMap<WorkspaceDb, WorkspaceDb>();
/** C adapters may throw raw connection/SQL errors. Normalize at the DB boundary
 * (never surface connection details). Gateway still owns partial-write semantics.
 */
function requestDb(getDb: () => WorkspaceDb): WorkspaceDb {
  let db: WorkspaceDb;
  try {
    db = getDb();
  } catch (error) {
    throw error instanceof WorkspaceError ? error : storageUnavailable();
  }
  const existing = safeAdapters.get(db);
  if (existing) return existing;
  const adapter: WorkspaceDb = {
    dialect: db.dialect,
    async query<T>(statement: Statement) {
      try {
        return await db.query<T>(statement);
      } catch (error) {
        throw error instanceof WorkspaceError ? error : storageUnavailable();
      }
    },
    async batch(statements: Statement[]) {
      try {
        return await db.batch(statements);
      } catch (error) {
        throw error instanceof WorkspaceError ? error : storageUnavailable();
      }
    },
  };
  safeAdapters.set(db, adapter);
  return adapter;
}
export function createEventControllers(options: EventControllerOptions = {}) {
  const getDb = options.db ?? getWorkspaceDb;
  const service = options.service ?? eventService;
  const clock = options.clock ?? (() => new Date().toISOString());
  const trust = () => options.catalogTrust ?? options.service?.trustPolicy ?? configuredTrust();
  // Lazy, per-request shared quota + persistence boundary. No direct fallback.
  const gateway = () =>
    createWorkspaceEventGateway(requestDb(getDb), service, clock,{catalogFirst:options.catalogFirst,catalogTrust:trust()});
  return {
    async search(req: Request): Promise<Response> {
      try {
        const input = parseSearch(await requestJson(req));
        const data = await gateway().searchEvents(input, req.signal);
        if (
          !data.events.length &&
          (data.warnings.includes("SEARCH_UNAVAILABLE") ||
            data.warnings.includes("NO_SEARCH_PROVIDER_CONFIGURED"))
        ) {
          const terminal = data.warnings.filter(w => /^(TAVILY|EXA|SERPER)_/.test(w)).at(-1);
          return failure(new RetrievalError(
            terminal?.endsWith("_RATE_LIMIT") ? "RATE_LIMIT" :
            terminal?.endsWith("_QUOTA") ? "QUOTA" :
            data.warnings.includes("REQUEST_TIMEOUT") || terminal?.endsWith("_TIMEOUT") ? "TIMEOUT" : "UNAVAILABLE"
          ));
        }
        // Keep persistedEventIds and CATALOG_PERSISTENCE_INCOMPLETE, even on partial saves.
        return response({ ok: true, data });
      } catch (e) {
        return failure(e);
      }
    },
    async verify(req: Request): Promise<Response> {
      try {
        const input = parseVerify(await requestJson(req));
        return response({
          ok: true,
          data: await gateway().verifyTicketAvailability(input),
        });
      } catch (e) {
        return failure(e);
      }
    },
    async detail(value: unknown): Promise<Response> {
      try {
        const eventId = parseEventId(value);
        const now = clock();
        const event = await getCatalogEvent(requestDb(getDb), eventId, now);
        if (!event)
          throw new WorkspaceError("EVENT_NOT_FOUND", "Event not found.", 404);
        return response({
          ok: true,
          data: { event: publicCatalogEvent(event, now, manualCatalogTrust(process.env,trust())) },
        });
      } catch (e) {
        return failure(e);
      }
    },
  };
}
export const eventControllers = createEventControllers();
