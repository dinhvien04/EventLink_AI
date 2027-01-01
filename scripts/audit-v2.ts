import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extname } from "node:path";
import { audit } from "../src/server/rag/audit.ts";
function read(path: string): unknown[] {
  const ext = extname(path).toLowerCase();
  if (statSync(path).size > 16000000) throw new Error();
  if (ext === ".csv" || ext === ".xlsx")
    return JSON.parse(
      execFileSync(
        "python3",
        [fileURLToPath(new URL("./read-v2.py", import.meta.url)), path],
        {
          encoding: "utf8",
          maxBuffer: 32_000_000,
          timeout: 30000,
          stdio: ["ignore", "pipe", "pipe"],
        },
      ),
    );
  const raw = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  if (ext === ".jsonl")
    return raw
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((s) => JSON.parse(s));
  if (ext !== ".json") throw new Error();
  const rows = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error();
  return rows;
}
try {
  const result = audit(process.argv.slice(2).flatMap(read));
  console.log(JSON.stringify(result));
  if (result.counts.REJECTED) process.exitCode = 2;
} catch {
  console.error(
    "Invalid local export. Check schema, size, format and decoder.",
  );
  process.exitCode = 1;
}
