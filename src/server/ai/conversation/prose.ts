import type { Locale } from "../../../contracts/eventlink.ts";

// A small, composable language for ungrounded chat. No free slots for names,
// URLs, inventory, numbers, actions or participant-supplied text. Return whole
// validated turns only, never a safe prefix from an otherwise unsafe answer.
const vi = {
  openers: [
    "Mình nghe đây",
    "Mình hiểu",
    "Mình hiểu rồi",
    "Mình hiểu cảm giác đó",
    "Mình rất vui được trò chuyện với bạn",
    "Nghe thú vị đấy",
    "Cứ từ từ nhé",
    "Bạn cứ kể tiếp nhé",
    "Chào bạn",
    "Mình ở đây để lắng nghe",
  ],
  leads: [
    "Bạn thích",
    "Bạn muốn",
    "Bạn muốn thử",
    "Bạn đang thích",
    "Bạn thích nghe",
    "Bạn muốn nghe",
    "Bạn thấy thoải mái hơn khi",
    "Bạn ưu tiên",
    "Bạn đang phân vân giữa",
    "Bạn có thích",
    "Bạn có muốn",
    "Bạn muốn mình gợi ý",
  ],
  choices: [
    "đi một mình",
    "đi cùng bạn bè",
    "đi cùng nhóm",
    "đi với bạn bè",
    "ngồi nghỉ",
    "đứng quẩy",
    "nghe nhạc",
    "nhạc gì",
    "thể loại nhạc nào",
    "nhạc nhẹ",
    "nhạc sôi động",
    "nhạc sống",
    "nhạc acoustic",
    "không khí như thế nào",
    "không khí nào",
    "không khí sôi động",
    "sôi động",
    "yên tĩnh",
    "một nơi yên tĩnh",
    "nơi yên tĩnh",
    "không gian yên tĩnh",
    "không gian nhỏ",
    "một buổi nhạc nhẹ",
    "một buổi diễn nhỏ",
    "một hoạt động nhẹ nhàng",
    "workshop",
    "concert",
    "vé đứng",
    "vé ngồi",
    "chỗ ngồi",
    "khu đứng",
    "đứng",
    "ngồi",
    "nghỉ chân",
    "gần sân khấu",
    "thoải mái di chuyển",
    "thử điều gì mới",
    "chia sẻ thêm",
    "kể thêm",
    "trò chuyện thêm",
    "nói thêm về sở thích của bạn",
    "bắt đầu từ đâu",
    "điều gì nhất",
    "điều gì",
    "mình giúp gì",
  ],
  suggestions: ["Bạn có thể thử", "Bạn có thể cân nhắc", "Mình gợi ý bạn thử"],
  join: [" hay ", " hoặc ", " và "],
  suffix: ["", " hơn", " không", " nhé", " nhỉ", " nào", " vậy", " không nhỉ"],
};
const en = {
  openers: [
    "Hi",
    "I'm listening",
    "I understand",
    "I hear you",
    "That sounds fun",
    "Take your time",
    "That makes sense",
  ],
  leads: [
    "Would you prefer",
    "Do you prefer",
    "Do you like",
    "Would you like",
    "Would you like to try",
    "What kind of",
    "Do you enjoy",
    "Would you rather",
  ],
  choices: [
    "a quieter setting",
    "a quiet venue",
    "a small group",
    "a lively crowd",
    "live music",
    "a concert",
    "a workshop",
    "standing",
    "sitting",
    "seated tickets",
    "going alone",
    "going with friends",
    "to talk more",
    "to tell me more",
    "music do you like",
    "music do you enjoy",
    "atmosphere do you prefer",
    "events do you enjoy",
  ],
  suggestions: ["You could try", "You could consider"],
  join: [" or ", " and "],
  suffix: ["", " more", " instead"],
};
const languages = { vi, en };
export function chatInstruction(locale: Locale) {
  const { openers, leads, choices, suggestions, join, suffix } =
    languages[locale];
  return [
    locale === "vi" ? "Respond in Vietnamese." : "Respond in English.",
    "This is conversation, not a lookup. Respond in plain text. Do not use tools. Do not mention facts, actions, names, links or numbers.",
    "Use an optional acknowledgment, optional suggestion, and one natural preference question. Choose only from these phrases, using the user's context. End each sentence with punctuation.",
    "Acknowledgments: " + openers.join(" / "),
    "Suggestions: " + suggestions.join(" / "),
    "Question starters: " + leads.join(" / "),
    "After a starter use one or two options: " + choices.join(" / "),
    "Join alternatives with " +
      join[0] +
      ". Optional endings: " +
      suffix.slice(1).join(" / "),
  ].join("\n");
}
function grammar(language: typeof vi) {
  const { openers, leads, choices, suggestions, join, suffix } = language;
  const oneOf = (parts: string[]) =>
    "(?:" +
    parts.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") +
    ")";
  const option = oneOf(choices);
  const pair = option + "(?:" + oneOf(join) + option + ")?";
  const opening = oneOf(openers) + "[.!]";
  const suggestion = oneOf(suggestions) + " " + pair + "[.!]";
  const question = oneOf(leads) + " " + pair + oneOf(suffix) + "\\?";
  return new RegExp(
    "^(?:" +
      opening +
      " )?(?:" +
      suggestion +
      " )?(?:" +
      question +
      "|" +
      suggestion +
      "|" +
      opening +
      ")$",
    "iu",
  );
}
const accepted = { vi: grammar(vi), en: grammar(en) };
export function safeConversationText(value: unknown, locale: Locale) {
  if (typeof value !== "string" || value.length > 480) return;
  const answer = value
    .normalize("NFC")
    .trim()
    .replace(/[ \n\r\t]+/g, " ");
  return accepted[locale].test(answer) ? answer : undefined;
}
