import { normalizeWords } from "../../lib/concierge.ts";
import { reserveQuota } from "../db/session.ts";
import type { WorkspaceDb } from "../db/client.ts";
import { model, registry, retrieve, vector } from "./index.ts";

export async function embedText(text: string, env = process.env, send = fetch) {
  const account = env.CLOUDFLARE_ACCOUNT_ID,
    token = env.CLOUDFLARE_AI_API_TOKEN;
  if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token)
    throw new Error("Missing AI configuration");
  const res = await send(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
    {
      method: "POST",
      signal: AbortSignal.timeout(2500),
      redirect: "error",
      cache: "no-store",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify({ text: [text] }),
    },
  );
  if (!res.ok) throw new Error("Embedding service unavailable");
  const body = await res.json();
  if (body?.success !== true) throw new Error("Embedding failed");
  return vector(body.result?.data?.[0]);
}

// Keys are bounded by the reviewed vocabulary. Never cache or embed user messages.
const cache = new Map<string, { expires: number; embedding: number[] }>();
async function queryVector(
  db: WorkspaceDb,
  topic: string,
  env: NodeJS.ProcessEnv,
) {
  const hit = cache.get(topic);
  cache.delete(topic);
  if (hit && hit.expires > Date.now()) {
    cache.set(topic, hit);
    return hit.embedding;
  }
  if (!(await reserveQuota(db, "rag:embedding", 30))) return;
  const embedding = await embedText(topic, env);
  if (cache.size >= 32) cache.delete(cache.keys().next().value!);
  cache.set(topic, { expires: Date.now() + 3600000, embedding });
  return embedding;
}

export async function explain(
  ids: string[],
  getDb: () => WorkspaceDb,
  env = process.env,
  advice = "",
) {
  const vocabulary = new Set(
    registry.flatMap((c) =>
      normalizeWords(c.keywords + " " + c.title).split(" "),
    ),
  );
  const terms = new Set(
    normalizeWords(advice)
      .split(" ")
      .filter((k) => k && k !== "ve" && vocabulary.has(k)),
  );
  const score = (keywords: string) =>
    [...new Set(normalizeWords(keywords).split(" "))].filter((k) =>
      terms.has(k),
    ).length;
  const approved = advice
    ? registry
        .filter((c) => score(c.keywords) > 0)
        .sort(
          (a, b) => score(b.keywords) * b.trust - score(a.keywords) * a.trust,
        )
    : registry.filter((c) => ids.includes(c.id));
  if (!approved.length) throw new Error("Unknown guide");
  let matches = approved;
  if (env.EVENTLINK_RAG_ENABLED === "1") {
    try {
      const db = getDb();
      if (db.dialect === "postgres") {
        const topic =
          [...terms].join(" ") || approved.map((c) => c.title).join(" và ");
        const embedding =
          env.EVENTLINK_AI_ENABLED === "1" &&
          env.EVENTLINK_RAG_EMBEDDINGS === "1"
            ? await queryVector(db, topic, env).catch(() => undefined)
            : undefined;
        const ranked = (await retrieve(db, topic, embedding)).filter((c) =>
          approved.includes(c),
        );
        if (advice && ranked.length) {
          // Weighted reciprocal ranks combine local phrase coverage with trusted DB scores.
          const weight = (c: (typeof registry)[number]) =>
            c.trust *
            (1 / (4 + approved.indexOf(c)) +
              (ranked.includes(c) ? 1 / (2 + ranked.indexOf(c)) : 0));
          matches = [...approved].sort((a, b) => weight(b) - weight(a));
        } else if (approved.every((c) => ranked.includes(c)))
          matches = [...new Set(ranked)];
      }
    } catch {
      // The reviewed public edition remains available without Postgres.
      console.warn("rag_index_unavailable");
    }
  }
  if (advice) matches = matches.slice(0, 1);
  const citations = [...new Set(matches.map((c) => c.url))];
  return (
    matches
      .map((c) => c.text + " [" + (citations.indexOf(c.url) + 1) + "]")
      .join("\n") +
    "\n" +
    citations.map((url, i) => "[" + (i + 1) + "] " + url).join("\n")
  );
}
