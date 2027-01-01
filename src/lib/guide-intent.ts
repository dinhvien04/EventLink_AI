import { normalizeWords } from "./concierge.ts";

// A small closed vocabulary keeps location, price, inventory and commands out of static retrieval.
export function guideIntent(message: string) {
  const q = normalizeWords(message).replace(/\b(vs|voi)\b/g, "va");
  if (/^(?:(?:tao|minh|toi|t) )?(?:cao \d+m\d* )?(?:nen |chon |nen chon )?(?:mua )?(?:ve )?(?:dung hay (?:ve )?ngoi|ngoi hay (?:ve )?dung)(?: nhi| vay| a)?$/.test(q) &&
      (!/mua/.test(q) || /nen mua/.test(q))) return ["choice"];
  if (/^(?:so sanh )?(?:ve )?(?:ga va (?:ve )?vip|vip va (?:ve )?ga)(?: khac nhau| khac| la)?(?: gi| the nao| ntn| ra sao)?$/.test(q)) return ["ga", "vip"];
  const term = /^(?:con )?(?:ve |goi |khu )?(ga|general admission|vip|standing|dung|ngoi|seated)(?: la gi| la j| nghia la gi| thi sao| la sao| la gi vay)$/.exec(q)?.[1];
  if (term) return [{ "general admission": "ga", dung: "standing", ngoi: "seated" }[term] ?? term];
  if (/^(?:di concert )?(?:co nen deo nut tai|bao ve thinh giac|nghe nhac an toan|bao ve tai)(?: khi di concert| khong| ko| the nao| nhu the nao)?$/.test(q)) return ["hearing"];
  if (adviceTerms(message)) return ["advice"];
  return [];
}

// Project broad advice queries onto public concepts. Do not forward arbitrary words or measurements.
export function adviceTerms(message: string) {
  const q = normalizeWords(message);
  if (!/\b(nen|tu van|phan van|chon|so sanh|khac nhau|tot hon|lam sao|cach nao|hop hon)\b/.test(q) ||
      /\b(gia|con ve|het ve|dat|mua ho|mua giup|cho tao|cho toi|huy|xoa|theo doi|them|luu|ban ve|hom nay|toi nay|ngay mai|o dau|bao nhieu|mien phi|show nay|concert nay|su kien nay|tai san|dia diem|lich|link)\b/.test(q) ||
      /\d/.test(q.replace(/\b[12]m\d{1,2}\b/g, ""))) return "";
  const concepts: [RegExp, string][] = [
    [/\b(ve dung|khu dung|standing|dung quay|dung xem)\b/, "vé đứng standing"],
    [/\b(ve ngoi|khu ngoi|ghe ngoi|ngoi xem|seated|ngoi|nghi chan)\b/, "vé ngồi seated"],
    [/\b(tam nhin|chieu cao|thap|lun|nhin san khau)\b/, "tầm nhìn chọn vé đứng hay ngồi"],
    [/\b(tieng on|nut tai|bao ve tai|thinh giac|chong on|loa to)\b/, "nút tai bảo vệ thính giác"],
  ];
  const parts = concepts.filter(([rule]) => rule.test(q)).map(([, term]) => term);
  if (!parts.length || (!/\b(ve|concert|show|san khau|khu|standing|seated|nut tai|thinh giac)\b/.test(q))) return "";
  if (parts.length > 1 && !parts.join(" ").includes("tai")) return "chọn vé đứng hay ngồi tầm nhìn";
  return parts.join(" ");
}
