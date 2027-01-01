import { unpricedNote } from "./unpriced.ts";
import {
  adviceTerms,
  guideIntent,
  rewriteGuide,
} from "../../lib/guide-intent.ts";
import { ASSISTANT_SERVER_MS, searchIssue, searchNotice } from "../../lib/assistant-search.ts";
import { explain } from "../rag/service.ts";
import {
  getWorkspaceDb,
  WorkspaceError,
  type WorkspaceDb,
} from "../db/client.ts";
import { reliableRuntime } from "./reliability/runtime.ts";
import { classify, diagnostics } from "./reliability/diagnostics.ts";
import { greeting, pricedConcert } from "./constraints.ts";
import type { EventService } from "../events/service.ts";
import {
  failure,
  guardOrigin,
  readJson,
  reserveAssistantInference,
  sessionFor,
  success,
  type Session,
} from "../db/session.ts";
import { parseAssistant, runAssistant } from "./assistant.ts";
import { withinDeadline } from "./deadline.ts";
import {
  ConfigError,
  ProviderError,
  createWorkersAi,
  modelConfig,
  type Model,
} from "./workers-ai.ts";

// Only fixed labels, field names and numeric statuses may reach the log.
function diagnose(stage: string, error: unknown) {
  const status = error instanceof WorkspaceError ? error.status : 503;
  if (status < 500 && status !== 429) return;
  console.warn("assistant_failure", {
    stage,
    status,
    errorCode: classify(error,stage==="database"||stage==="session"||stage==="quota"?"DATABASE_UNAVAILABLE":"TOOL_UNAVAILABLE"),
    ...(status === 504 ? { reason: "TIMEOUT" } : {}),
    ...(error instanceof ConfigError ? error.issues : {}),
    ...(error instanceof ProviderError
      ? { upstreamStatus: error.upstreamStatus }
      : {}),
  });
}

export function createAssistantController(
  getDb: () => WorkspaceDb = getWorkspaceDb,
  getModel: () => Model = () => createWorkersAi(modelConfig()),
  service?: EventService,
) {
  return async function POST(req: Request): Promise<Response> {
    let session: Session | undefined;
    let stage = "request";
    let started=performance.now();
    try {
      const signal = AbortSignal.any([req.signal, AbortSignal.timeout(ASSISTANT_SERVER_MS)]);
      guardOrigin(req);
      const input = parseAssistant(
        await withinDeadline(signal, () => readJson(req)),
      );
      const hello = greeting(input);
      if (hello) return success({answer:hello, events:[], evidence:[], toolTrace:[], warnings:[], suggestedActions:[]});
      const query = pricedConcert(input);
      const question = rewriteGuide(
        input.message,
        input.history.at(-2)?.content,
      );
      const topics =
        question === input.message &&
        input.history.length &&
        /thi sao[? ]*$/i.test(
          input.message.normalize("NFD").replace(/\p{M}/gu, ""),
        )
          ? []
          : guideIntent(question);
      if (!query && topics.length && input.locale === "vi" && !input.constraints) {
        stage = "guides";
        const answer = await withinDeadline(signal, () =>
          explain(
            topics,
            getDb,
            process.env,
            topics[0] === "advice" ? adviceTerms(question) : "",
          ),
        );
        return success({
          answer,
          events: [],
          warnings: [],
          suggestedActions: [],
          evidence: [],
          toolTrace: [],
        });
      }
      stage = "config";
      const model = query ? undefined : getModel();
      stage = "database";
      const db = getDb();
      stage = "session";
      session = await withinDeadline(signal, () => sessionFor(req, db));
      stage = "runtime";
      const runtime = reliableRuntime(db, session.ownerId, input, signal, service);
      if (query) {
        // Fully specified first turn. No model guesses or inference credits.
        stage = "search_events";
        started=performance.now();
        const result = await withinDeadline(signal, () => runtime.search(query));
        const vi = input.locale !== "en";
        const notice = searchNotice(searchIssue(result.warnings),vi);
        const answer = result.events.length
          ? [vi ? "Đây là các concert phù hợp theo giá vé. Tình trạng còn vé chưa được xác minh."
                : "These concerts match the ticket price filter. Availability is unverified.", notice].filter(Boolean).join(" ")
          : notice || (vi ? "Chưa tìm thấy concert có bằng chứng giá vé phù hợp."
                 : "No concert with a verified matching ticket price was found.");
        const note = !result.events.length && !result.warnings.includes("CATALOG_UNAVAILABLE")
          ? await unpricedNote(db,query,signal,service?.trustPolicy) : undefined;
        if(note)result.warnings.push("UNPRICED_SCHEDULES_ONLY");
        return success({answer:note?answer+"\n\n"+note.text:answer,events:result.events,evidence:note?.evidence??result.evidence,persistedEventIds:result.persistedEventIds,
          warnings:result.warnings,suggestedActions:[],toolTrace:[{name:"search_events",status:"completed",detail:null}]},session);
      }
      const reserve = async () => {
        if (signal.aborted)
          throw new WorkspaceError(
            "TIMEOUT",
            "Assistant request timed out.",
            504,
          );
        const now = new Date().toISOString();
        // Reserve global and active-owner quotas, serialized against erasure.
        if (!(await reserveAssistantInference(db, session!.ownerId, now)))
          throw new WorkspaceError(
            "QUOTA_EXCEEDED",
            "Assistant inference budget exhausted.",
            429,
          );
      };
      stage = "assistant";
      return success(
        runtime.finish(await runAssistant(input, runtime, model!, reserve, signal, (phase,error)=>{
          if(phase==="tool") runtime.failed(error);
          else diagnose(phase,error);
        })),
        session,
      );
    } catch (error) {
      if (stage === "search_events") {
        diagnostics(new Set(["search_events"]))("search_events",classify(error),started);
      } else if (stage !== "assistant") diagnose(stage, error);
      if (
        error instanceof WorkspaceError &&
        error.code === "WORKSPACE_UNAVAILABLE"
      )
        return failure(
          new WorkspaceError(
            "WORKSPACE_UNAVAILABLE",
            "Assistant storage is unavailable.",
            503,
          ),
          session,
        );
      return failure(error, session);
    }
  };
}
