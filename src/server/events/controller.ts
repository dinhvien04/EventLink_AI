import type { ApiResponse, ApiErrorCode } from "../../contracts/eventlink.ts";
import { RetrievalError } from "../search/types.ts";
import { eventService, type EventService } from "./service.ts";
import { InputError } from "./validation.ts";
const MAX_BODY = 16_384;
async function requestJson(req: Request): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? ""))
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
      ...(status === 429 ? { "Retry-After": "60" } : {}),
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
export function createEventControllers(service: EventService = eventService) {
  return {
    async search(req: Request): Promise<Response> {
      try {
        const data = await service.searchEvents(await requestJson(req));
        if (
          !data.events.length &&
          (data.warnings.includes("SEARCH_UNAVAILABLE") ||
            data.warnings.includes("NO_SEARCH_PROVIDER_CONFIGURED"))
        ) {
          const quota = data.warnings.some(
            (w) => w.endsWith("_RATE_LIMIT") || w.endsWith("_QUOTA"),
          );
          return failure(new RetrievalError(quota ? "QUOTA" : "UNAVAILABLE"));
        }
        return response({ ok: true, data });
      } catch (e) {
        return failure(e);
      }
    },
    async verify(req: Request): Promise<Response> {
      try {
        return response({
          ok: true,
          data: await service.verifyTicketAvailability(await requestJson(req)),
        });
      } catch (e) {
        return failure(e);
      }
    },
  };
}
export const eventControllers = createEventControllers();
