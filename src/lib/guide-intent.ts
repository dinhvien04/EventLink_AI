import { rankGuides, unsafeGuideText } from "./guide-retrieval.ts";
import { normalizeWords } from "./concierge.ts";

// Reject live questions before scoring, even if they contain a high-scoring tier.
function dynamic(q: string) {
  return (
    /\b(gia|con ve|het ve|ton ve|sold out|dat|mua ho|mua giup|huy|xoa|theo doi|them|luu|ban ve|hom nay|toi nay|mai|tuan|thang|ngay|o dau|bao nhieu|mien phi|show nay|concert nay|su kien nay|suat|tai san|dia diem|lich|link|gui xe|dang ban|mo ban|co ve|con cho|tim|tai|o)\b/.test(
      q.replace(/\b(nut|bit|bao ve|u|dinh|nghi) tai\b/g, ""),
    ) ||
    /\d/.test(q.replace(/\b[12]m\d{1,2}\b/g, "")) ||
    (/\bmua\b/.test(q) && !/\bnen mua\b/.test(q))
  );
}
export function guideIntent(message: string) {
  const q = normalizeWords(message).replace(/\b(vs|voi)\b/g, "va");
  if (unsafeGuideText(message)) return [];
  // "Ở concert" can describe a general listening environment. Keep the
  // location guard intact for named concerts, dates, prices and bookings.
  if (/^(?:cach )?(?:chong on|bao ve tai|bao ve thinh giac) (?:o|khi di) concert(?: the nao| nhu the nao| ra sao)?$/.test(q))
    return ["hearing"];
  if (dynamic(q)) return [];
  if (
    /^(?:(?:tao|minh|toi|t) )?(?:cao \d+m\d* )?(?:nen |chon |nen chon )?(?:mua )?(?:ve )?(?:dung hay (?:ve )?ngoi|ngoi hay (?:ve )?dung)(?: nhi| vay| a)?$/.test(
      q,
    ) &&
    (!/mua/.test(q) || /nen mua/.test(q))
  )
    return ["choice"];
  if (
    /^(?:so sanh )?(?:ve )?(?:ga va (?:ve )?vip|vip va (?:ve )?ga)(?: khac nhau| khac| la)?(?: gi| the nao| ntn| ra sao)?$/.test(
      q,
    )
  )
    return ["ga", "vip"];
  const term =
    /^(?:con )?(?:ve |goi |khu )?(ga|general admission|vip|standing|dung|ngoi|seated)(?: la gi| la j| nghia la gi| thi sao| la sao| la gi vay)$/.exec(
      q,
    )?.[1];
  if (term)
    return [
      { "general admission": "ga", dung: "standing", ngoi: "seated" }[term] ??
        term,
    ];
  if (
    /^(?:di concert )?(?:co nen deo nut tai|bao ve thinh giac|nghe nhac an toan|bao ve tai)(?: khi di concert| khong| ko| the nao| nhu the nao)?$/.test(
      q,
    )
  )
    return ["hearing"];
  if (adviceTerms(message)) return ["advice"];
  if (
    !/\b(la|nghia|giai thich|khai niem|dinh nghia|phan biet|viet tat|hieu|lam sao|cach|dung de|co nen|khac gi|gi vay)\b/.test(
      q,
    )
  )
    return [];
  const hits = rankGuides(q);
  if (!hits.length || hits[0].score - (hits[1]?.score ?? 0) < 0.04) return [];
  return [hits[0].id];
}

// Only an immediately preceding user definition can resolve an elliptical follow-up.
export function rewriteGuide(message: string, previous?: string) {
  if (!previous || !guideIntent(previous).length) return message;
  const q = normalizeWords(message);
  if (
    /^(con )?(loai|hang|ve|goi) (nay|do) (nghia la gi|la sao|thi sao)$/.test(q)
  ) {
    const ids = guideIntent(previous);
    if (ids.length === 1 && ids[0] !== "advice") return previous;
  }
  if (
    /^(con )?(vip|ga|standing|seated|ve ngoi|ve dung)( (thi sao|nhi))?$/.test(q)
  )
    return q.replace(/^con /, "").replace(/ (thi sao|nhi)$/, "") + " là gì";
  return message;
}

// Project broad advice queries onto public concepts. Do not forward arbitrary words or measurements.
export function adviceTerms(message: string) {
  const q = normalizeWords(message);
  if (unsafeGuideText(message) || dynamic(q)) return "";
  const hits = rankGuides(message);
  if (
    hits.length &&
    /\b(tu van|cach|phan van|nen|lam sao)\b/.test(q) &&
    hits[0].matched.length >= 2
  )
    return hits[0].matched.join(" ");
  if (
    !/\b(nen|tu van|phan van|chon|so sanh|khac nhau|tot hon|lam sao|cach nao|hop hon)\b/.test(
      q,
    ) ||
    /\b(gia|con ve|het ve|dat|mua ho|mua giup|cho tao|cho toi|huy|xoa|theo doi|them|luu|ban ve|hom nay|toi nay|ngay mai|o dau|bao nhieu|mien phi|show nay|concert nay|su kien nay|tai san|dia diem|lich|link)\b/.test(
      q,
    ) ||
    /\d/.test(q.replace(/\b[12]m\d{1,2}\b/g, ""))
  )
    return "";
  const concepts: [RegExp, string][] = [
    [/\b(ve dung|khu dung|standing|dung quay|dung xem)\b/, "vé đứng standing"],
    [
      /\b(ve ngoi|khu ngoi|ghe ngoi|ngoi xem|seated|ngoi|nghi chan)\b/,
      "vé ngồi seated",
    ],
    [
      /\b(tam nhin|chieu cao|thap|lun|nhin san khau)\b/,
      "tầm nhìn chọn vé đứng hay ngồi",
    ],
    [
      /\b(tieng on|nut tai|bao ve tai|thinh giac|chong on|loa to)\b/,
      "nút tai bảo vệ thính giác",
    ],
  ];
  const parts = concepts
    .filter(([rule]) => rule.test(q))
    .map(([, term]) => term);
  if (
    !parts.length ||
    !/\b(ve|concert|show|san khau|khu|standing|seated|nut tai|thinh giac)\b/.test(
      q,
    )
  )
    return "";
  if (parts.length > 1 && !parts.join(" ").includes("tai"))
    return "chọn vé đứng hay ngồi tầm nhìn";
  return parts.join(" ");
}
