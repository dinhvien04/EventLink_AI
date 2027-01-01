import { fromNeon } from "../src/server/db/neon.ts";
import { one } from "../src/server/db/client.ts";
import { publish, registry } from "../src/server/rag/index.ts";
import { embedText } from "../src/server/rag/service.ts";

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.log({ dryRun: true, chunks: registry.length, maxEmbeddingRequests: registry.length });
    return;
  }
  const url = process.env.EVENTLINK_RAG_IMPORT_URL;
  if (args.join(" ") !== "--apply" || !url || process.env.VERCEL || process.env.NODE_ENV === "production")
    throw new Error("Development only");
  const target = new URL(url);
  if (!/^\/eventlink_rag_test_[a-z0-9_]+$/.test(target.pathname) || target.searchParams.has("options"))
    throw new Error("Invalid test database");
  const db = fromNeon(url);
  const info = await one<{name:string}>(db, "SELECT current_database() AS name");
  if (info?.name !== target.pathname.slice(1)) throw new Error("Destination mismatch");
  const embeddings = process.env.EVENTLINK_RAG_EMBEDDINGS === "1";
  if (embeddings && registry.length > 20) throw new Error("Review import budget");
  console.log(await publish(db, embeddings ? embedText : undefined));
}

main().catch(() => {
  console.error("RAG import failed. Check isolated target, permissions, migration and provider.");
  process.exitCode = 1;
});
