import { foldCatalog } from "../../lib/catalog-location.ts";

export interface Occurrence {
  title: string;
  category: string;
  venue: string | null;
  city: string | null;
  startsAt: string | null;
  localStartDate?: string | null;
  artistNames?: string[];
  sourceUrl?: string | null;
}

// Only equivalent localities here. A merged province is not a venue.
export function normalizeName(value: string | null) {
  return foldCatalog(value ?? "")
    .replace(/\b(?:san van dong|s v d)\b/g, "svd")
    .replace(/\b(?:trung tam hoi nghi quoc gia|ncc ha noi)\b/g, "ncc ha noi")
    .replace(/\b(?:san van dong quoc gia|svd quoc gia) my dinh\b/g, "svd my dinh")
    .replace(/\b(?:tp hcm|tphcm|hcmc?|sai gon|tp ho chi minh|thanh pho ho chi minh)\b/g, "ho chi minh")
    .replace(/\b(?:hn|hanoi|tp ha noi|thanh pho ha noi)\b/g, "ha noi")
    .replace(/\b(?:v league|vleague|giai vo dich quoc gia|vdqg) ?([12])\b/g, "vleague $1")
    .replace(/\b(?:clb |cau lac bo )?cong an ha noi\b/g, "cahn")
    .replace(/\b(?:m tp|mtp)\b/g, "mtp")
    .replace(/\b(?:ca si|nghe si)\b/g, "").replace(/ +/g, " ").trim();
}

const day = (e: Occurrence) => e.localStartDate || (e.startsAt && Number.isFinite(Date.parse(e.startsAt))
  ? new Date(Date.parse(e.startsAt) + 7 * 3600000).toISOString().slice(0,10) : null);
const artists = (e: Occurrence) => e.artistNames?.map(normalizeName).filter(Boolean).sort().join("|");

export function compareOccurrences(a: Occurrence, b: Occurrence) {
  const distinct = (reason: string) => ({ decision:"DISTINCT" as const, score:0, reasons:[reason] });
  if (day(a) && day(b) && day(a) !== day(b)) return distinct("day");
  if (a.startsAt && b.startsAt && Date.parse(a.startsAt) !== Date.parse(b.startsAt)) return distinct("time");
  if (a.city && b.city && normalizeName(a.city) !== normalizeName(b.city)) return distinct("city");
  const x = normalizeName(a.title), y = normalizeName(b.title);
  const left = new Set(x.split(" ")), right = new Set(y.split(" "));
  const shared = [...left].filter(word => right.has(word)).length;
  const similarity = shared / new Set([...left,...right]).size;
  const sameName = !!x && x === y;
  const sameArtists = !!artists(a) && artists(a) === artists(b);
  const sameVenue = !!a.venue && !!normalizeName(a.venue) && normalizeName(a.venue) === normalizeName(b.venue);
  const sport = a.category === "sports" || b.category === "sports";
  if (sport && !sameName) return distinct("different_fixture");
  if (!sameName && similarity < 0.6 && !(sameArtists && sameVenue)) return distinct("title");
  const reasons = [sameName ? "title" : "similar_title"];
  let score = sameName ? 40 : Math.round(30 * similarity);
  if (day(a) && day(a) === day(b)) { score += 10; reasons.push("day"); }
  if (a.startsAt && b.startsAt) { score += 20; reasons.push("time"); }
  if (sameVenue) { score += 20; reasons.push("venue"); }
  if (a.city && b.city) { score += 10; reasons.push("city"); }
  if (sameArtists) reasons.push("artists");
  if (a.sourceUrl && b.sourceUrl && a.sourceUrl !== b.sourceUrl) reasons.push("different_urls");
  const conflict = a.category !== b.category || (artists(a) && artists(b) && !sameArtists);
  if (conflict) { score = Math.min(score,75); reasons.push("conflict"); }
  // Generic league labels do not identify a pair of opponents.
  const namedFixture = !sport || (/[–—]|\s-\s|\bvs\b/i.test(a.title) && /[–—]|\s-\s|\bvs\b/i.test(b.title));
  const decision = score === 100 && namedFixture ? "MATCH" as const : "REVIEW" as const;
  return {decision, score, reasons};
}
