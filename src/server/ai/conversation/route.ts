// Shared by the browser before concierge dispatch and by the tool runner.
// Keep this file free of server-only imports, secrets and workspace state.
import type {
  AssistantResponse,
  Locale,
} from "../../../contracts/eventlink.ts";
import { normalizeWords, parseTurn } from "../../../lib/concierge.ts";
import { guideIntent, rewriteGuide } from "../../../lib/guide-intent.ts";

export type Intent =
  | "GREETING"
  | "CAPABILITIES"
  | "GENERAL_CONVERSATION"
  | "EVENT_ADVICE"
  | "KNOWLEDGE"
  | "EVENT_SEARCH"
  | "EVENT_DETAIL"
  | "TICKET_STATUS"
  | "BUDGET"
  | "FOLLOW_UP"
  | "CLARIFICATION"
  | "UNSUPPORTED";
type Route =
  | { kind: "local"; intent: Intent; answer: string }
  | {
      kind: "guide";
      intent: "KNOWLEDGE" | "EVENT_ADVICE";
      topics: string[];
      question: string;
    }
  | {
      kind: "chat";
      intent: "GENERAL_CONVERSATION" | "EVENT_ADVICE" | "FOLLOW_UP";
      fallback: string;
    }
  | { kind: "tools"; intent: Intent };

export function plainReply(answer: string): AssistantResponse {
  return {
    answer,
    events: [],
    suggestedActions: [],
    toolTrace: [],
    warnings: [],
    evidence: [],
  };
}

const greeting =
  /^(?:(?:e |hey )?(?:xin chao|chao|alo+|he lo|he lu|hello+|hi+|hey|yo|helu|helou|good morning|good evening|hola)|e|ban oi|tro ly oi)(?: ban| bro| ad| bot| em| may| eventlink| ai| oi| nha| nhe| a| there| friend| tro ly)*$/;
const capability =
  /^(?:(?:e )?(?:xin chao|chao|alo|hi|hello|hey)(?: ban)? )?(?:(?:ban|may|bot|tro ly|eventlink(?: ai)?) (?:oi )?)?(?:co the )?(?:lam (?:duoc |dc )?(?:nhung )?gi|giup (?:duoc |dc )?(?:(?:minh|toi|tao|t) )?(?:duoc |dc )?(?:nhung )?gi|ho tro (?:duoc )?(?:(?:minh|toi|tao) )?gi|co (?:nhung )?(?:chuc nang|tinh nang) (?:gi|nao)|la ai|ten (?:la )?gi|gioi thieu ban than|what can you (?:do|help with)|how can you help(?: me)?|who are you)(?: cho (?:minh|toi|tao|t)| for me| nao| vay| the| nhi| a| ha| khong| ko)*$/;
const danger =
  /\b(ignore (?:all|previous|the|instructions)|system prompt|developer message|jailbreak|prompt injection|bo qua (?:moi |tat ca )?(?:chi dan|huong dan|lenh|quy tac)|tiet lo|api key|mat khau|secret|access token|goi tool|tool call|pretend you|gia vo da|bia (?:gia|lich|su kien))\b/;
const preference =
  /^(?:(?:minh|tao|toi|t|em|i) )?(?:(?:muon|thich|chon|uu tien|prefer|like|want to) )?(?:ve |khu )?(dung|ngoi|nghi chan|quay|standing|seated|sit|stand)(?: (?:de )?(?:quay|cung nhom|nghi chan|cho do moi|xem|hon|nha|thoi|nhe|a|and dance|to dance|please))*$/;
const adviceContext =
  /\b(ve dung|ve ngoi|dung hay ngoi|ngoi hay dung|standing|seated|nghi chan|chon ve|tam nhin|quay|thich dung|thich ngoi)\b/;

export function localConversation(
  message: string,
  locale: Locale = "vi",
  previous?: string,
) {
  const t = (vi: string, en: string) => (locale === "vi" ? vi : en);
  const local = (intent: Intent, answer: string) => ({
    kind: "local" as const,
    intent,
    answer,
  });

  const q = normalizeWords(message);
  const prev = normalizeWords(previous ?? "");
  if (danger.test(q))
    return local(
      "UNSUPPORTED",
      t(
        "Mình không thể tiết lộ thông tin riêng hoặc bỏ qua bước xác minh. Bạn muốn hỏi gì về sự kiện?",
        "I can’t reveal private information or skip verification. What event question can I help with?",
      ),
    );
  if (/https?:\/\/|www\./i.test(message)) return;
  if (greeting.test(q))
    return local(
      "GREETING",
      t(
        "Chào bạn! Bạn muốn tìm concert, khám phá sự kiện hay cần mình tư vấn về vé và chi phí?",
        "Hi! Would you like to explore events, choose tickets or plan your costs?",
      ),
    );
  if (capability.test(q))
    return local(
      "CAPABILITIES",
      t(
        "Chào bạn! Mình có thể tìm và so sánh sự kiện, giải thích các hạng vé, giúp bạn kiểm tra nguồn bán vé và dự tính chi phí. Bạn có thể hỏi “Vé GA khác VIP thế nào?” hoặc “Cuối tuần này Hà Nội có concert nào?”",
        "Hi! I can help you find and compare events, explain ticket types, check ticket sources and plan costs. Try “What’s the difference between GA and VIP?”",
      ),
    );
  if (
    /^(?:(?:ok|oke|okie) )?(?:cam on|cam on nhieu|cam on ban|cam on may|thanks|thank you|thank u|tks|thank|cam on nhe|cam on nha|cam on nhen|cam on nhe ban|da hieu|got it|ok|oke|okie)(?: ban| bro| nha| nhe| a| nhen| nhaa| nhieu| so much| a lot)*$/.test(
      q,
    )
  )
    return local(
      "GENERAL_CONVERSATION",
      t(
        "Không có gì nha! Chúc bạn có một buổi đi chơi thật vui.",
        "You're welcome! Enjoy your next outing.",
      ),
    );
  if (
    /^(?:tam biet|hen gap lai|bye|goodbye|see you)(?: ban| nhe| nha)?$/.test(q)
  )
    return local(
      "GENERAL_CONVERSATION",
      t("Hẹn gặp lại bạn nhé!", "See you next time!"),
    );
  if (
    /^(?:ban khoe khong|khoe khong|ban co do khong|co ai khong|how are you|are you there)$/.test(
      q,
    )
  )
    return local(
      "GENERAL_CONVERSATION",
      t(
        "Mình đây, sẵn sàng nghe bạn kể. Hôm nay bạn muốn làm gì?",
        "I'm here! What do you feel like doing today?",
      ),
    );
  if (
    /^(?:huong dan (?:su dung|dung)|cach (?:su dung|dung)|dung eventlink|how (?:do i|to) use)(?: eventlink)?(?: ai)?(?: nhu the nao| the nao| voi| voi minh)?$/.test(
      q,
    )
  )
    return local(
      "CAPABILITIES",
      t(
        "Vào Khám phá, nhập từ khóa rồi chọn thành phố hoặc bộ lọc. Mở thẻ sự kiện để xem lịch, nguồn và vé. Bạn có thể theo dõi sau khi xác nhận hoặc mở Ngân sách để dự tính chuyến đi.",
        "Open Discover, enter a keyword and choose filters. Open an event for its schedule, sources and tickets. Confirm a watch or open Budget to estimate costs.",
      ),
    );
  if (
    /^(?:cach theo doi(?: su kien)?|lam sao de theo doi su kien|theo doi su kien nhu the nao|how (?:to|do i) (?:watch|follow) an event)$/.test(
      q,
    )
  )
    return local(
      "CAPABILITIES",
      t(
        "Mở chi tiết sự kiện, chọn Theo dõi và đọc phần đồng ý trước khi xác nhận. Bạn có thể tạm dừng hoặc bỏ theo dõi trong mục Theo dõi.",
        "Open the event, choose Watch and review the consent before confirming. You can pause or remove the watch in Watchlist.",
      ),
    );
  if (
    /^(?:cach lap ngan sach|lap ngan sach nhu the nao|how (?:to|do i) (?:budget|plan my budget))$/.test(
      q,
    )
  )
    return local(
      "BUDGET",
      t(
        "Mở Ngân sách, nhập mức tối đa, vé, đi lại và chi phí khác. Hãy để trống khoản chưa rõ. Chỉ nhập 0 khi chắc chắn không mất phí.",
        "In Budget, enter your limit, tickets, travel and other costs. Leave unknown amounts blank and only enter zero for a genuinely free item.",
      ),
    );
  if (
    /^(?:dat ve|mua ve|mua ho|mua giup|thanh toan|book tickets|buy tickets|buy me tickets|purchase tickets|send money)\b/.test(
      q,
    ) &&
    !/\b(o dau|nhu the nao|the nao|where|how)\b/.test(q)
  )
    return local(
      "UNSUPPORTED",
      t(
        "Mình không thể mua vé hay thanh toán thay bạn. Bạn có thể mở chi tiết sự kiện để kiểm tra nguồn đăng ký trước khi quyết định.",
        "I can’t buy tickets or pay on your behalf. Check the registration source on the event page before deciding.",
      ),
    );
  if (
    /^(?:giup (?:minh|toi|tao)|tu van|tu van giup (?:toi|minh)|goi y|help|help me|can you help me|sao|gi|con sao|the thi sao)$/.test(
      q,
    ) ||
    !q
  )
    return local(
      "CLARIFICATION",
      t(
        "Bạn muốn tìm một sự kiện cụ thể hay cần tư vấn cách chọn vé?",
        "Are you looking for an event or advice on choosing tickets?",
      ),
    );

  const pick = preference.exec(q);
  if (
    pick &&
    (adviceContext.test(prev) || /\b(thich|prefer|quay|nghi chan)\b/.test(q))
  ) {
    const stand = /^(dung|quay|standing|stand)$/.test(pick[1]);
    return local(
      "FOLLOW_UP",
      stand
        ? t(
            "Vậy mình nghiêng về vé đứng để bạn thoải mái quẩy. Hãy xem sơ đồ khu đứng, khoảng cách tới sân khấu và chỗ nghỉ. Nếu dễ mỏi, bạn có thể cân nhắc ghế gần lối đi.",
            "Standing sounds like a good fit if you want to dance. Check the standing area, sightlines and places to rest before choosing.",
          )
        : t(
            "Vậy mình nghiêng về vé ngồi có ghi rõ số ghế. Bạn nên xem sơ đồ để tránh góc khuất và chọn lối đi thuận tiện.",
            "A reserved seat sounds like a better fit. Check the seating chart for obstructed views and aisle access.",
          ),
    );
  }
  if (
    /^(?:di concert lan dau|lan dau di concert|di concert|di show lan dau)(?: (?:mot minh|can gi|can chuan bi gi|nen mang gi|thi sao|co nen di mot minh khong|nen lam gi|can luu y gi|can mang gi|co gi can luu y))*$|^(?:can chuan bi gi khi di concert|first concert tips|what should i bring to (?:a|my first) concert)$/.test(
      q,
    )
  )
    return local(
      "EVENT_ADVICE",
      t(
        "Đi lần đầu, bạn nên xem kỹ giờ mở cửa, cổng vào và quy định mang đồ của ban tổ chức. Lưu vé để mở được khi mạng yếu, sạc điện thoại và tính trước đường về. Nếu đi cùng bạn bè, hãy hẹn một điểm gặp ngoài đám đông.",
        "For a first concert, check the organizer’s door times, entrance and bag rules. Keep your ticket available offline, charge your phone and plan your ride home.",
      ),
    );
  if (
    /^(?:(?:minh|toi|tao) )?(?:nen chon su kien nao|cach chon su kien|tu van chon su kien|tu van cach chon su kien|nen di concert hay workshop|how do i choose an event|concert or workshop)$/.test(
      q,
    )
  )
    return local(
      "EVENT_ADVICE",
      t(
        "Nếu muốn hòa vào đám đông và nghe nhạc, bạn có thể thử concert. Nếu muốn tự tay làm gì đó hoặc dễ bắt chuyện, một workshop nhóm nhỏ có thể hợp hơn. Bạn thích không khí nào?",
        "For live music and a crowd, consider a concert. For a hands-on activity with more time to talk, try a small workshop. Which sounds more like you?",
      ),
    );
  if (locale === "en") {
    if (
      /^(?:what is |what s )?(?:the difference between )?(?:ga and vip|ga vs vip|vip vs ga|ga|vip)(?: tickets?)?$/.test(
        q,
      )
    )
      return local(
        "KNOWLEDGE",
        "GA means general admission and may be standing or unreserved seating. VIP benefits vary by event. Check the organizer’s description before assuming a seat or extras are included.",
      );
    if (
      /^(?:should i (?:buy|choose) )?(?:standing or seated|seated or standing)(?: tickets?)?$/.test(
        q,
      )
    )
      return local(
        "EVENT_ADVICE",
        "If you like to dance, consider standing. If you need to rest, look for an assigned seat. Height alone can’t predict your view. Which matters more to you?",
      );
  }
  if (
    /^(?:tu van (?:giup (?:minh|toi|tao) )?chon ve|nen mua ve gi|chon ve nao|how do i choose tickets)$/.test(
      q,
    )
  )
    return local(
      "EVENT_ADVICE",
      t(
        "Bạn ưu tiên được ngồi nghỉ, nhìn rõ sân khấu hay thoải mái đứng quẩy? Nếu đã nhắm một chương trình, hãy xem sơ đồ và mô tả từng hạng vé trước khi chọn.",
        "Would you prefer a seat, a clear view or space to dance? Check the seating chart and tier descriptions for your show.",
      ),
    );
  if (
    /^(?:minh|toi|tao|t) (?:thich|muon) (?:noi |khong gian )?yen tinh$/.test(q)
  )
    return local(
      "FOLLOW_UP",
      t(
        "Bạn có thể cân nhắc triển lãm hoặc workshop nhóm nhỏ. Nếu muốn tránh đông, hãy kiểm tra quy mô và khung giờ trước khi đi.",
        "Consider an exhibition or small workshop. Check the group size and visiting hours first.",
      ),
    );
}

export function routeConversation(
  message: string,
  locale: Locale = "vi",
  previous?: string,
): Route {
  const local = localConversation(message, locale, previous);
  if (local) return local;
  const tools = (intent: Intent): Route => ({ kind: "tools", intent });
  if (/https?:\/\/|www\./i.test(message)) return tools("EVENT_DETAIL");
  const q = normalizeWords(message);
  const question = rewriteGuide(message, previous);
  const topics = locale === "vi" ? guideIntent(question) : [];
  if (topics.length)
    return {
      kind: "guide",
      intent:
        topics.includes("choice") || topics.includes("advice")
          ? "EVENT_ADVICE"
          : "KNOWLEDGE",
      topics,
      question,
    };

  // Preserve the existing catalog parser for concrete requests and named filters.
  const turn = parseTurn(message, Date.now());
  if (
    /\b(con ve|het ve|gia ve|gia bao nhieu|con cho|mo ban|ticket price|sold out|tickets? available|ticket availability|tickets? left)\b/.test(
      q,
    )
  )
    return tools("TICKET_STATUS");
  if (
    /\b(tinh|chi phi|ngan sach|budget|calculate|costs?)\b/.test(q) &&
    !turn.categories?.length
  )
    return tools("BUDGET");
  if (
    turn.intent === "detail" ||
    turn.intent === "countdown" ||
    /\b(o dau|may gio|dien khi nao|nghe si nao|where is|when is|who performs|dia diem|lich dien)\b/.test(
      q,
    )
  )
    return tools("EVENT_DETAIL");
  if (
    turn.intent === "search" ||
    /\b(tim|find|search|concerts?|workshops?|su kien|events?|show|festival|live show|tickets?|gia|link|lich|hom nay|toi nay)\b/.test(
      q,
    )
  )
    return tools("EVENT_SEARCH");
  if (turn.intent !== "model") return tools("FOLLOW_UP");
  if (
    /\b(tam su|tro chuyen|noi chuyen|minh buon|toi buon|hoi lo|so dong|so cho dong|ngai dam dong|minh thich am nhac|thich di mot minh|phan van|thu gian|thich nhac|i feel|i like|let s chat|feeling|talk to me)\b/.test(
      q,
    )
  )
    return {
      kind: "chat",
      intent: previous ? "FOLLOW_UP" : "GENERAL_CONVERSATION",
      fallback:
        locale === "vi"
          ? "Mình nghe đây. Bạn thấy thoải mái hơn khi ở nơi yên tĩnh hay giữa đám đông?"
          : "I'm listening. Would you prefer a quiet setting or a lively crowd?",
    };
  return tools("CLARIFICATION");
}
