import { unsafeGuideText } from "../../lib/guide-retrieval.ts";
import { publicUrl } from "../search/url.ts";
import { createHash } from "node:crypto";
import { normalizeWords } from "../../lib/concierge.ts";
import { rows, sql, type WorkspaceDb } from "../db/client.ts";
import guides from "./guides.json" with { type: "json" };

type Guide = (typeof guides)[number];
export type Embed = (text: string) => Promise<number[]>;
export const model = "@cf/baai/bge-m3";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export function chunks(doc: Guide) {
  // Only the version reviewed in Git is publishable. Never accept arbitrary Sheet text.
  if (
    !/^[a-z][a-z0-9_-]{0,63}$/.test(doc.id) ||
    !doc.title.trim() ||
    !doc.keywords.trim() ||
    !Number.isFinite(doc.trust) ||
    doc.trust <= 0 ||
    doc.trust > 1 ||
    publicUrl(doc.url).protocol !== "https:" ||
    unsafeGuideText([doc.title, doc.text, doc.keywords].join(" ")) ||
    doc.scope !== "STATIC" ||
    doc.status !== "VERIFIED" ||
    !["Knowledge", "Glossary"].includes(doc.kind) ||
    !guides.some((g) => JSON.stringify(g) === JSON.stringify(doc))
  )
    throw new Error("Unapproved guide");
  return doc.text.split(/\n\s*\n/).map((text, n) => {
    if (!text.trim() || text.length > 600)
      throw new Error("Review paragraph boundaries");
    const input = doc.title + "\n" + text;
    return {
      ...doc,
      text,
      key: doc.id + ":" + n,
      input,
      digest: hash(model + "\n" + input),
    };
  });
}
export const registry = guides.flatMap(chunks);
if (new Set(registry.map((c) => c.key)).size !== registry.length)
  throw new Error("Duplicate guide");
export function vector(data: unknown) {
  if (
    !Array.isArray(data) ||
    data.length !== 1024 ||
    !data.every((x) => Number.isFinite(x) && Math.abs(x) < 1e10) ||
    !data.some((x) => Math.abs(x) > 1e-12)
  )
    throw new Error("Invalid embedding");
  return data as number[];
}

export async function publish(db: WorkspaceDb, embed?: Embed) {
  if (db.dialect !== "postgres" || !registry.length)
    throw new Error("Missing Postgres or corpus");
  const old = await rows<{ id: string; digest: string; ready: boolean }>(
    db,
    "SELECT id,digest,embedding IS NOT NULL AS ready FROM public.eventlink_rag_chunks",
  );
  const batch = [
    sql(
      "DELETE FROM public.eventlink_rag_chunks WHERE NOT (id = ANY(?::text[]))",
      "{" + registry.map((c) => c.key).join(",") + "}",
    ),
  ];
  let requests = 0;
  for (const c of registry) {
    const ready = old.some(
      (o) => o.id === c.key && o.digest === c.digest && o.ready,
    );
    let value = null;
    if (embed && !ready) {
      value = JSON.stringify(vector(await embed(c.input)));
      requests++;
    }
    batch.push(
      sql(
        `INSERT INTO public.eventlink_rag_chunks AS old(id,digest,indexed_text,trust,embedding)
      VALUES(?,?,to_tsvector('simple',?),?::real,?::vector)
      ON CONFLICT(id) DO UPDATE SET digest=excluded.digest, indexed_text=excluded.indexed_text,
      trust=excluded.trust, embedding=CASE WHEN old.digest=excluded.digest
      THEN coalesce(excluded.embedding,old.embedding) ELSE excluded.embedding END
      WHERE old.digest<>excluded.digest OR old.indexed_text<>excluded.indexed_text OR
        old.trust<>excluded.trust OR (old.embedding IS NULL AND excluded.embedding IS NOT NULL)`,
        c.key,
        c.digest,
        normalizeWords(c.keywords + " " + c.input),
        String(c.trust),
        value,
      ),
    );
  }
  await db.batch(batch);
  return { chunks: registry.length, requests };
}

export async function retrieve(
  db: WorkspaceDb,
  terms: string,
  embedding?: number[],
) {
  const tokens = [
    ...new Set(normalizeWords(terms).split(" ").filter(Boolean)),
  ].slice(0, 24);
  if (!tokens.length || db.dialect !== "postgres") return [];
  const hits = await rows<{ id: string; digest: string; score: number }>(
    db,
    `
    WITH q AS (SELECT to_tsquery('simple', ?) AS words, ?::vector AS v),
    scored AS (SELECT id,digest,trust,ts_rank_cd(indexed_text,q.words,32) AS lex,
      coalesce(1-(embedding <=> q.v),0) AS similarity
      FROM public.eventlink_rag_chunks CROSS JOIN q)
    SELECT id,digest,trust*(0.55*lex + 0.45*greatest(0,similarity)) AS score
    FROM scored WHERE lex>0 OR similarity>=0.65 ORDER BY score DESC,id LIMIT 8`,
    tokens.join(" | "),
    embedding ? JSON.stringify(vector(embedding)) : null,
  );
  // The DB can rank IDs, never supply model instructions, citations or answer text.
  return hits.flatMap((hit) =>
    registry.filter((c) => c.key === hit.id && c.digest === hit.digest),
  );
}
