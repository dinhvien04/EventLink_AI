import {
  adviceTerms,
  guideIntent,
  rewriteGuide,
} from "../../lib/guide-intent.ts";
import { explain } from "../rag/service.ts";
import {
  getWorkspaceDb,
  WorkspaceError,
  type WorkspaceDb,
} from "../db/client.ts";
import { createIntegratedToolRuntime } from "../db/integration.ts";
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
) {
  return async function POST(req: Request): Promise<Response> {
    let session: Session | undefined;
    let stage = "request";
    try {
      const signal = AbortSignal.any([req.signal, AbortSignal.timeout(24000)]);
      guardOrigin(req);
      const input = parseAssistant(
        await withinDeadline(signal, () => readJson(req)),
      );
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
      if (topics.length && input.locale === "vi" && !input.constraints) {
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
      const model = getModel();
      stage = "database";
      const db = getDb();
      stage = "session";
      session = await withinDeadline(signal, () => sessionFor(req, db));
      const runtime = createIntegratedToolRuntime({
        db,
        ownerId: session.ownerId,
      });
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
        await runAssistant(input, runtime, model, reserve, signal, diagnose),
        session,
      );
    } catch (error) {
      if (stage !== "assistant") diagnose(stage, error);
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
