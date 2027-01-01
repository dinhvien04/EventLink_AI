// Offline validation. Never dispatch a function or accept authority from an export.
import Ajv from "ajv";
import { integratedToolDefinitions } from "../db/integration.ts";
import { searchArgs } from "../ai/constraints.ts";
import { canonicalUrl } from "../search/url.ts";
import { unsafeGuideText } from "../../lib/guide-retrieval.ts";
import { normalizeWords } from "../../lib/concierge.ts";
import guides from "./guides.json" with { type: "json" };

const ajv = new Ajv({ format: "full", ownProperties: true });
const tools = new Map(
  integratedToolDefinitions.map(({ function: f }) => [
    f.name,
    ajv.compile(f.parameters),
  ]),
);
export function validCall(name: string, value: unknown) {
  try {
    const args = typeof value === "string" ? JSON.parse(value) : value;
    if (!tools.get(name)?.(args)) return false;
    if (name === "search_events" || name === "search_concert_catalog")
      searchArgs(name, JSON.stringify(args), {
        history: [],
        message: "audit",
        locale: "vi",
      });
    for (const field of ["url", "officialUrl"])
      if (args[field] && !canonicalUrl(args[field])) return false;
    return true;
  } catch {
    return false;
  }
}
const kinds = [
  "Knowledge",
  "Glossary",
  "Sources",
  "Conversation",
  "Function Calling",
  "Error Handling",
];
const statuses = ["REJECTED", "REVIEW", "VERIFIED"] as const;
type Status = (typeof statuses)[number];
const read = (x: unknown) =>
  typeof x === "string" ? x.normalize("NFC").trim() : "";
const identifier = /^[\w.-]{1,100}$/;
function normalize(value: unknown) {
  const r = (
    value && typeof value === "object" && !Array.isArray(value) ? value : {}
  ) as Record<string, unknown>;
  const fields = [
    "id",
    "kind",
    "status",
    "origin",
    "scope",
    "title",
    "text",
    "knowledgeId",
    "sourceId",
    "url",
    "tool",
  ] as const;
  return {
    ...(Object.fromEntries(fields.map((k) => [k, read(r[k])])) as Record<
      (typeof fields)[number],
      string
    >),
    args: r.args,
  };
}
type Entry = ReturnType<typeof normalize>;
function grams(s: string) {
  const result = new Set<string>();
  for (let i = 0; i < s.length - 2; i++) result.add(s.slice(i, i + 3));
  return result;
}
function fingerprints(rows: Entry[], flags: Set<string>[]) {
  const previous = new Map<string, number>();
  const groups = new Map<string, Array<{ i: number; g: Set<string> }>>();
  for (const [i, r] of rows.entries()) {
    const normalized = normalizeWords(r.title + " " + r.text);
    if (!normalized || r.kind === "Sources") continue;
    const key =
      r.kind +
      " " +
      normalized +
      (r.kind === "Function Calling" ? JSON.stringify([r.tool, r.args]) : "");
    const before = previous.get(key);
    if (before !== undefined) {
      flags[i].add("duplicateContent");
      flags[before].add("duplicateContent");
      continue;
    }
    previous.set(key, i);
    if (normalized.length < 12 || r.kind === "Function Calling") continue;
    const g = grams(normalized.slice(0, 1200));
    const prior = groups.get(r.kind) ?? [];
    for (const x of prior) {
      if (Math.min(x.g.size, g.size) < 0.8 * Math.max(x.g.size, g.size))
        continue;
      let common = 0;
      for (const t of g) if (x.g.has(t)) common++;
      if (2 * common >= 0.9 * (g.size + x.g.size)) {
        flags[x.i].add("nearDuplicate");
        flags[i].add("nearDuplicate");
      }
    }
    prior.push({ i, g });
    groups.set(r.kind, prior);
  }
}

export function audit(input: unknown[]) {
  if (!Array.isArray(input) || !input.length || input.length > 10000)
    throw new Error("Invalid batch");
  const rows = input.map(normalize);
  const flags = rows.map(() => new Set<string>());
  const ids = new Map<string, number>();
  const counts: Record<Status, number> = {
    VERIFIED: 0,
    REVIEW: 0,
    REJECTED: 0,
  };
  const issues: Record<string, number> = {};
  let mock = 0,
    validCalls = 0;
  for (const [i, r] of rows.entries()) {
    const f = flags[i];
    if (
      !identifier.test(r.id) ||
      !kinds.includes(r.kind) ||
      !statuses.some((x) => x === r.status) ||
      !["MOCK", "REAL"].includes(r.origin) ||
      !r.scope ||
      (!r.text && r.kind !== "Sources") ||
      (["Knowledge", "Glossary"].includes(r.kind) && !r.title)
    )
      f.add("schema");
    if (r.origin === "MOCK") {
      mock++;
      f.add("mock");
    }
    if (ids.has(r.id)) {
      f.add("duplicateId");
      flags[ids.get(r.id)!].add("duplicateId");
    }
    ids.set(r.id, i);
    if (r.kind === "Sources" || r.url) {
      if (!r.url.startsWith("https://") || !canonicalUrl(r.url))
        f.add("invalidURL");
    }
    if (
      ["Knowledge", "Glossary"].includes(r.kind) &&
      unsafeGuideText(r.title + " " + r.text)
    )
      f.add("unsafeText");
    if (r.kind === "Function Calling") {
      if (r.tool === "search_concerts") f.add("legacyTool");
      if (!validCall(r.tool, r.args)) f.add("invalidCall");
      else validCalls++;
      if (["monitor_ticket_release", "get_watchlist"].includes(r.tool))
        f.add("requiresOwner");
    }
  }
  fingerprints(rows, flags);
  const link = (i: number, id: string, kinds: string[], reason: string) => {
    const j = ids.get(id);
    if (
      j === undefined ||
      !kinds.includes(rows[j].kind) ||
      flags[j].has("duplicateId")
    ) {
      flags[i].add(reason);
      return;
    }
    return j;
  };
  // Resolve links in dependency order, regardless of file order.
  const approved = new Set<number>();
  for (const kind of [
    "Sources",
    "Knowledge",
    "Glossary",
    "Conversation",
    "Function Calling",
    "Error Handling",
  ]) {
    for (const [i, r] of rows.entries()) {
      if (r.kind !== kind) continue;
      const f = flags[i];
      if (kind === "Sources") {
        if (
          r.scope === "SOURCE" &&
          guides.some((g) => g.url === r.url) &&
          !f.size &&
          r.status === "VERIFIED"
        )
          approved.add(i);
      }
      if (kind === "Knowledge" || kind === "Glossary" || r.sourceId) {
        const j = link(i, r.sourceId, ["Sources"], "missingSource");
        if (j !== undefined) {
          if (!approved.has(j)) f.add("unverifiedSource");
          if (
            r.scope === "STATIC" &&
            !f.size &&
            r.status === "VERIFIED" &&
            guides.some(
              (g) =>
                r.id === "PUB-" + g.id &&
                g.kind === kind &&
                g.url === rows[j].url &&
                g.title === r.title &&
                g.text === r.text &&
                (!r.url || r.url === g.url),
            )
          )
            approved.add(i);
        }
      }
      if (r.knowledgeId || (kind === "Conversation" && r.scope === "STATIC")) {
        const j = link(
          i,
          r.knowledgeId,
          ["Knowledge", "Glossary"],
          "missingKnowledge",
        );
        if (j !== undefined && !approved.has(j)) f.add("unverifiedKnowledge");
      }
    }
  }
  for (const [i, r] of rows.entries()) {
    const f = flags[i];
    const reject =
      r.status === "REJECTED" ||
      ["schema", "invalidURL", "duplicateId", "unsafeText"].some((x) =>
        f.has(x),
      );
    const status = reject
      ? "REJECTED"
      : approved.has(i) && !f.size
        ? "VERIFIED"
        : "REVIEW";
    counts[status]++;
    if (status === "REVIEW" && r.status === "VERIFIED") f.add("needsEvidence");
    for (const issue of f) issues[issue] = (issues[issue] ?? 0) + 1;
  }
  return { dryRun: true, total: rows.length, counts, issues, mock, validCalls };
}
