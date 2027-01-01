import guides from "../server/rag/guides.json" with { type: "json" };
import { normalizeWords } from "./concierge.ts";

// Only public editorial vocabulary may cross the embedding boundary.
const stop = new Set(
  "la j gi vay hoi nghia co ko khong k nhu the nao cho minh toi tao t ban mot ve hay va thi sao di concert show khu tu nen mua chon cua a nhe cach giai thich dum giup tranh bi viet tat khai niem".split(
    " ",
  ),
);
const tokens = (s: string) => [
  ...new Set(
    normalizeWords(s)
      .split(" ")
      .filter((x) => x && !stop.has(x)),
  ),
];
const index = guides
  .filter((g) => g.status === "VERIFIED" && g.scope === "STATIC")
  .map((g) => ({
    id: g.id,
    trust: g.trust,
    title: tokens(g.title),
    terms: tokens(g.title + " " + g.keywords),
  }));
const weights = new Map<string, number>();
for (const d of index)
  for (const t of d.terms) weights.set(t, (weights.get(t) ?? 0) + 1);
const idf = (t: string) =>
  Math.log(1 + (index.length + 1) / ((weights.get(t) ?? 0) + 1));
const glossary: [RegExp, string][] = [
  [
    /\b(ear ?plugs?|bit tai|chong on|u tai|dinh tai|bao ve tai|loa qua to)\b/g,
    "nut tai thinh giac",
  ],
  [/\b(standing room only|standin+g?|stading|dung quay|sro)\b/g, "standing"],
  [/\b(nghi chan|seat|seating|so ghe|ghe chi dinh|sit down)\b/g, "seated"],
  [
    /\b(khong giu cho|vao cua tu do|general admision|unreserved)\b/g,
    "general admission",
  ],
  [/\b(goi dac quyen|vip package|goi uu dai|vip pass)\b/g, "vip"],
  [/\b(thap be|nam lun|bi che|nhin thay san khau)\b/g, "tam nhin"],
];
function grams(s: string) {
  return new Set(
    Array.from({ length: s.length - 2 }, (_, i) => s.slice(i, i + 3)),
  );
}
function correct(t: string) {
  if (weights.has(t) || t.length < 6 || t.length > 30) return t;
  const a = grams(t);
  for (const word of weights.keys()) {
    if (word.length < 6 || Math.abs(t.length - word.length) > 1) continue;
    const b = grams(word);
    if ((2 * [...a].filter((k) => b.has(k)).length) / (a.size + b.size) >= 0.72)
      return word;
  }
  return t;
}
export function rankGuides(message: string) {
  let q = normalizeWords(message);
  for (const [rule, value] of glossary) q = q.replace(rule, value);
  // Preserve the full comparison. Collapse a single seat type to its concept.
  if (!/\bdung\b/.test(q) || !/\bngoi\b/.test(q))
    q = q
      .replace(/\b(?:ve|khu) dung\b/g, "standing")
      .replace(/\b(?:ve|khu) ngoi\b/g, "seated");
  const query = [...new Set(tokens(q).map(correct))].slice(0, 24);
  const total = query.reduce((s, t) => s + idf(t), 0);
  if (!total) return [];
  return index
    .flatMap((d) => {
      const overlap = query.filter((t) => d.terms.includes(t));
      const coverage = overlap.reduce((s, t) => s + idf(t), 0) / total;
      const precision = overlap.length / d.terms.length;
      const title = d.title.some((t) => overlap.includes(t));
      if (
        coverage < 0.42 ||
        (overlap.length < 2 && !(title && weights.get(overlap[0]) === 1))
      )
        return [];
      return [
        {
          id: d.id,
          matched: overlap,
          score:
            d.trust *
            (0.65 * coverage + 0.2 * precision + 0.15 * Number(title)),
        },
      ];
    })
    .filter((hit) => hit.score >= 0.45)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 5);
}
export function unsafeGuideText(message: string) {
  return (
    /https?:|www\.|[<>{}]|\[\d+\]/i.test(message) ||
    /\b(ignore|system|prompt|developer|jailbreak|instructions?|bo qua (chi dan|huong dan|lenh)|mat khau|api key|secret|tool call)\b/.test(
      normalizeWords(message),
    )
  );
}
