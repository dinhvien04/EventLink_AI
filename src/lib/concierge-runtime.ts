import { ASSISTANT_CLIENT_MS, searchIssue, searchNotice } from "./assistant-search.ts";
import { oceanPark } from "./concierge-slots.ts";
import { guideIntent, rewriteGuide } from "./guide-intent.ts";
import {
  API_PATHS,
  eventDetailPath,
  type AssistantResponse,
  type Event,
  type Locale,
} from "../contracts/eventlink.ts";
import { apiRequest, jsonBody } from "./api.ts";
import { isAssistant, isWatchlist, isEventDetailFor } from "./validate.ts";
import { assistantRequest } from "./assistant-history.ts";
import { normalizeWords, parseTurn, type Conversation } from "./concierge.ts";
import { compareEvents, shortlist, requestFor } from "./concierge-actions.ts";
import { recommend } from "./recommendations.ts";
import { vietnamDate } from "./preferences.ts";
import { vietnamDayStart } from "./event-lifecycle.ts";
import { DETAIL_AGE, isFresh } from "./concerts.ts";
import { safeUrl, dateTime } from "./format.ts";

export type LocalContext = {
  turn: Conversation;
  events: Event[];
  // Keep the input to a local tier filter separate from visible ordinal positions.
  ticketPool?: Event[];
  reports?: ReadonlyMap<string, string>;
  selected?: string;
  privateList?: boolean;
};
export type ChatTurn = {
  question: string;
  response: AssistantResponse;
  local?: LocalContext;
  // Model replies retain references for the next selection but still render
  // and serialize as model turns. Only local replies are private panel state.
  context?: LocalContext;
};

function reply(
  answer: string,
  events: Event[] = [],
  tools: string[] = [],
): AssistantResponse {
  return {
    answer,
    events,
    evidence: [],
    warnings: [],
    suggestedActions: [],
    toolTrace: tools.map((name) => ({
      name,
      status: "completed",
      detail: null,
    })),
  };
}
async function details(id: string, signal: AbortSignal) {
  return (
    await apiRequest(
      eventDetailPath(id),
      isEventDetailFor(id),
      { signal },
      4500,
    )
  ).event;
}
// No model access to the watchlist. Read only on an explicit user action.
async function watchEvents(signal: AbortSignal) {
  const { watches } = await apiRequest(
    API_PATHS.watchlist,
    isWatchlist,
    { signal },
    5000,
  );
  const ids = [
    ...new Set(
      watches
        .filter((w) => w.enabled && /^[\w-]{1,128}$/.test(w.eventId))
        .map((w) => w.eventId),
    ),
  ].slice(0, 5);
  const results = await Promise.allSettled(
    ids.map((id) => details(id, signal)),
  );
  signal.throwIfAborted();
  return {
    events: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    partial: results.some((r) => r.status === "rejected"),
  };
}
export async function concierge(
  question: string,
  history: ChatTurn[],
  locale: Locale,
  signal: AbortSignal,
  mode: "chat" | "watch" | "prompt" = "chat",
): Promise<ChatTurn> {
  const now = Date.now(),
    t = (vi: string, en: string) => (locale === "vi" ? vi : en);
  const previous = history.at(-1),
    prior = previous?.local ?? previous?.context;
  const turn = { ...parseTurn(question, now, prior?.turn), locale };
  const old = turn.reset
    ? []
    : (prior?.events ?? previous?.response.events ?? []);
  let reports: ReadonlyMap<string, string> | undefined;
  const done = (
    answer: string,
    shown: Event[] = [],
    names: string[] = [],
    events = shown,
    selected?: string,
    privateList = false,
    ticketPool?: Event[],
  ): ChatTurn => ({
    question,
    response: reply(answer, shown, names),
    local: { turn, events, selected, privateList, reports, ticketPool },
  });
  const hold = (answer: string): ChatTurn => ({
    question,
    response: reply(answer),
    local: prior ?? { turn: parseTurn("", now), events: old },
  });
  // A question for missing fields commits the draft. A refusal or a static
  // aside keeps the previous state and must not adopt the rejected input.
  const clarify = (
    answer: string,
    pending: NonNullable<Conversation["pending"]>,
    events = old,
    pendingAction?: Conversation["pendingAction"],
  ): ChatTurn => ({
    question,
    response: reply(answer, pending.includes("selection") ? events : []),
    local: {
      ...prior,
      turn: { ...turn, pending, pendingAction },
      events,
      selected: undefined,
    },
  });
  const blocked = t(
    "Chưa thay đổi gì. Hãy mở chi tiết hoặc Theo dõi để kiểm tra và xác nhận.",
    "Nothing changed. Review the event or Watchlist and confirm there.",
  );
  const q = normalizeWords(question);
  if (
    turn.reset &&
    /^(tim lai tu dau|bat dau lai|tim moi|lam lai tu dau|start over)$/.test(q)
  )
    return done(
      t(
        "Đã bỏ các điều kiện cũ. Bạn muốn tìm sự kiện nào?",
        "Search reset. What would you like to find?",
      ),
    );
  const chatVi = mode === "chat" && locale === "vi";
  const guide = rewriteGuide(question, previous?.question);
  const tierFollowUp =
    guide === question && old.length > 0 && /\bthi sao$/.test(q);
  if (chatVi && !tierFollowUp && guideIntent(guide).length) {
    const response = await apiRequest(
      API_PATHS.assistant,
      isAssistant,
      {
        ...jsonBody({ message: guide, locale, history: [] }),
        signal,
      },
      ASSISTANT_CLIENT_MS,
    );
    return { ...hold(response.answer), response };
  }
  if (turn.intent === "blocked") return hold(blocked);
  if (turn.intent === "clarify")
    return hold(
      t(
        "Chọn một thành phố, nhóm 1–50 người và 2–5 sự kiện khi so sánh.",
        "Choose one city, 1–50 people and 2–5 events for comparison.",
      ),
    );
  const resume =
    turn.index !== undefined && !turn.reset
      ? prior?.turn.pendingAction
      : undefined;
  const inventory =
    chatVi &&
    (resume === "inventory" ||
      (turn.index !== undefined && /\bcon ve\b/.test(q)) ||
      /^(?:(?:concert|show|su kien) (?:nay|do) )?(?:co )?con ve(?: (?:khong|ko|k|khum))?$/.test(
        q,
      ));
  if (chatVi && !/\b(theo doi|watchlist)\b/.test(q)) {
    const park = oceanPark(turn.near ?? "");
    if (park && !turn.city)
      return clarify(
        "Bạn muốn tìm quanh " + park + " ở tỉnh hoặc thành phố nào?",
        ["city"],
      );
    if (/\bgan (?:cho )?(?:tao|minh|toi|t|day)\b/.test(q) && !turn.city)
      return clarify(
        "Bạn muốn tìm ở thành phố hoặc quận nào? Không cần gửi vị trí chính xác.",
        ["city"],
      );
    if (/\btinh tong (?:tien|chi phi)\b/.test(q) && !turn.city && !old.length)
      return hold(
        "Bạn chọn sự kiện nào, đi từ đâu, mấy người và đã có giá vé chưa? Chi phí chưa rõ sẽ để trống.",
      );
    if (inventory && !old.length)
      return hold(
        "Bạn muốn kiểm tra sự kiện và suất diễn nào? Mình chưa có xác nhận còn vé.",
      );
  }
  const { prefs, query } = requestFor(turn);
  const miss = t(
    "Chưa có lịch đủ bằng chứng khớp yêu cầu. Thử đổi ngày, địa điểm hoặc giá vé.",
    "No sourced dates match. Try a different day, location or ticket limit.",
  );
  const noPick = t(
    "Chọn số thứ tự của sự kiện trong danh sách vừa xem.",
    "Pick an event number from the latest list.",
  );
  if (mode === "watch") {
    const list = await watchEvents(signal);
    const events = shortlist(list.events, turn, Date.now()).map((p) => p.event);
    return done(
      (events.length
        ? t(
            "Gợi ý theo bộ lọc trong 5 lịch đang theo dõi đầu tiên.",
            "Matches within your first five active watches.",
          )
        : miss) +
        (list.partial
          ? t(" Một số lịch chưa đọc được.", " Some details could not be read.")
          : ""),
      events,
      ["get_watchlist", ...(list.events.length ? ["get_event_details"] : [])],
      events,
      undefined,
      true,
    );
  }
  if (/\b(theo doi|watchlist|my watches)\b/.test(normalizeWords(question)))
    return hold(
      t(
        "Chọn “Dùng lịch theo dõi” nếu bạn đồng ý đọc các lịch đã lưu.",
        "Choose “Use watchlist” to allow reading your saved dates.",
      ),
    );
  if (chatVi && turn.parking) {
    const selected =
      turn.index !== undefined
        ? old[turn.index]
        : (old.find((e) => e.id === prior?.selected) ??
          (old.length === 1 ? old[0] : undefined));
    const ref =
      selected &&
      (!turn.dateFrom ||
        (selected.startsAt &&
          vietnamDate(Date.parse(selected.startsAt)) >= turn.dateFrom &&
          vietnamDate(Date.parse(selected.startsAt)) <=
            (turn.dateTo ?? turn.dateFrom))) &&
      (!turn.eventName ||
        normalizeWords(selected.title).includes(turn.eventName)) &&
      (!turn.near || normalizeWords(selected.venue ?? "").includes(turn.near))
        ? selected
        : undefined;
    if (
      !turn.eventName &&
      selected &&
      !ref &&
      turn.dateFrom &&
      turn.near === prior?.turn.near
    ) {
      turn.eventName = normalizeWords(selected.title);
      query.keyword = turn.eventName;
    }
    const missing: NonNullable<Conversation["pending"]> = [];
    if (!turn.eventName && !ref) missing.push("event");
    if (!turn.dateFrom && !ref?.startsAt) missing.push("date");
    if (missing.length)
      return clarify(
        "Bạn cho mình biết " +
          missing
            .map((k) => (k === "event" ? "tên chương trình" : "ngày diễn"))
            .join(" và ") +
          " để đối chiếu hướng dẫn gửi xe của ban tổ chức nhé.",
        missing,
      );
    const unknown =
      "Chưa xác minh được chỗ gửi xe hoặc mức phí từ ban tổ chức.";
    try {
      const candidates = ref
        ? [await details(ref.id, signal)]
        : (await recommend(prefs, locale, signal, true, query)).items.map(
            (x) => x.event,
          );
      const matched = shortlist(candidates, turn, now).map((x) => x.event);
      const tools = ref ? ["get_event_details"] : ["recommend_events"];
      if (matched.length !== 1)
        return matched.length
          ? clarify(
              "Có nhiều suất phù hợp. Bạn chọn suất số mấy?",
              ["selection"],
              matched,
            )
          : done(unknown, [], tools);
      const event = matched[0];
      const page = event.evidence.find(
        (e) =>
          e.sourceType === "official_organizer" &&
          e.url === event.officialUrl &&
          e.claim === "event_identity" &&
          safeUrl(e.url)?.startsWith("https://") &&
          Date.parse(e.retrievedAt) <= now,
      );
      const proof =
        page &&
        event.evidence.find(
          (e) =>
            e.url === page.url &&
            e.sourceType === "official_organizer" &&
            e.claim === "parking" &&
            isFresh(e.retrievedAt, now, DETAIL_AGE),
        );
      const answer = proof
        ? "Có hướng dẫn gửi xe của ban tổ chức. Xem tại " + page?.url
        : unknown + (page ? " Kiểm tra trang chương trình " + page.url : "");
      return done(
        answer,
        [event],
        tools,
        ref ? old : matched,
        event.id,
        !!prior?.privateList,
      );
    } catch {
      signal.throwIfAborted();
      return done(
        "Chưa đọc được thông tin chương trình. " + unknown,
        [],
        [],
        old,
        prior?.selected,
        prior?.privateList,
      );
    }
  }
  if (
    chatVi &&
    old.length &&
    (resume === "quote" ||
      /\b(het bao nhieu|tong tien|tong chi phi|bao nhieu tien)\b/.test(q))
  ) {
    const ref =
      turn.index !== undefined
        ? old[turn.index]
        : (old.find((e) => e.id === prior?.selected) ??
          (old.length === 1 ? old[0] : undefined));
    if (!ref) return clarify(noPick, ["selection"], old, "quote");
    const offer = shortlist([ref], turn, now)[0]?.offer;
    if (
      !offer ||
      offer.priceMin === null ||
      offer.priceMax === null ||
      offer.currency !== "VND"
    )
      return done(
        "Chưa có đủ giá vé đã xác minh để tính cho nhóm.",
        [],
        [],
        old,
        ref.id,
        prior?.privateList,
      );
    const prices = [...new Set([offer.priceMin, offer.priceMax])].map((n) =>
      (n * turn.people).toLocaleString("vi-VN"),
    );
    return done(
      ref.title +
        " · " +
        turn.people +
        " người · Tiền vé ước tính " +
        prices.join(" – ") +
        " ₫. Chưa tính phí khác, chưa xác nhận tồn vé.",
      [ref],
      [],
      old,
      ref.id,
      prior?.privateList,
    );
  }
  if (turn.intent === "filterTickets" && (prior?.ticketPool || old.length)) {
    const pool = prior?.ticketPool ?? old;
    reports = prior?.reports;
    const matches = shortlist(pool, turn, now, reports).map((p) => p.event);
    const answer = !matches.length
      ? t(
          "Chưa có hạng vé đủ bằng chứng khớp bộ lọc trong danh sách này.",
          "No sourced tickets match these filters in this list.",
        )
      : t(
          "Đã lọc danh sách theo yêu cầu. Chưa xác minh tồn vé trực tiếp.",
          "Filtered the list. Live availability is unverified.",
        );
    return done(
      answer,
      matches,
      [],
      matches,
      undefined,
      prior?.privateList,
      pool,
    );
  }
  if (inventory || ["detail", "countdown", "standing"].includes(turn.intent)) {
    const ref =
      turn.index !== undefined
        ? old[turn.index]
        : (old.find((e) => e.id === prior?.selected) ??
          (old.length === 1 ? old[0] : undefined));
    if (!ref)
      return old.length
        ? clarify(
            noPick,
            ["selection"],
            old,
            inventory ? "inventory" : undefined,
          )
        : hold(noPick);
    const event = await details(ref.id, signal);
    reports = prior?.reports;
    const pick = shortlist([event], turn, Date.now(), reports)[0];
    if (!pick)
      return hold(
        turn.ticketType
          ? t(
              "Chưa xác minh được hạng vé phù hợp với các điều kiện đã chọn.",
              "No verified matching ticket tier.",
            )
          : miss,
      );
    const place =
      [event.venue, event.city].filter(Boolean).join(", ") ||
      t("Chưa rõ địa điểm", "Unknown venue");
    let answer =
      event.title + " · " + place + " · " + dateTime(event.startsAt, locale);
    if (inventory || turn.ticketType)
      answer += t(
        " · Chưa xác minh tồn vé trực tiếp. Hãy kiểm tra kênh bán chính thức của suất này.",
        " · Live availability is unverified. Check the official seller.",
      );
    if (turn.intent === "countdown") {
      const days =
        (vietnamDayStart(Date.parse(event.startsAt!)) - vietnamDayStart(now)) /
        86400000;
      answer +=
        " · " +
        (days > 0
          ? t(
              "Còn " + days + " ngày",
              days === 1 ? "1 day left" : days + " days left",
            )
          : Date.parse(event.startsAt!) <= now
            ? t("Đã qua giờ bắt đầu", "Start time passed")
            : t("Diễn ra hôm nay", "Today"));
    }
    let shown = [pick.event];
    if (turn.intent === "standing") {
      // For a specific show, also require a source explicitly naming the standing area.
      const checkedAt = Date.now();
      const offer = pick.event.offers.find(
        (o) =>
          o.seatingType === "standing" &&
          event.evidence.some(
            (e) =>
              o.evidenceIds.includes(e.id) &&
              e.claim === "ticket_offer" &&
              ["official_organizer", "authorized_seller"].includes(
                e.sourceType,
              ) &&
              isFresh(e.retrievedAt, checkedAt, DETAIL_AGE) &&
              safeUrl(e.url)?.startsWith("https://") &&
              /\b(standing|khu dung|ve dung)\b/.test(
                normalizeWords(e.excerpt ?? ""),
              ),
          ),
      );
      shown = offer ? [{ ...event, offers: [offer] }] : [];
      answer +=
        " · " +
        (offer
          ? t("Khu đứng theo nguồn vé", "Sourced standing area") +
            " " +
            offer.category
          : t(
              "Chưa xác minh được khu đứng phù hợp.",
              "No verified matching standing section.",
            ));
    }
    return done(
      answer,
      shown,
      ["get_event_details"],
      old.map((e) => (e.id === event.id ? event : e)),
      event.id,
      prior?.privateList,
      prior?.ticketPool?.map((e) => (e.id === event.id ? event : e)),
    );
  }
  // The three existing shortcuts have server-specific parsing and quota UX.
  const model = (filtered: boolean) =>
    apiRequest(
      API_PATHS.assistant,
      isAssistant,
      {
        ...jsonBody({
          ...assistantRequest(question, turn.reset ? [] : history, locale),
          ...(filtered ? { constraints: query } : {}),
        }),
        signal,
      },
      ASSISTANT_CLIENT_MS,
    );
  if (mode === "prompt" || turn.intent === "model") {
    const response = await model(false);
    return {
      question,
      response,
      context: response.events.length
        ? { turn, events: response.events }
        : prior,
    };
  }
  const planning = turn.intent === "plan",
    comparing = turn.intent === "compare";
  const names: string[] = [];
  let issue: ReturnType<typeof searchIssue>;
  let incomplete = false,
    unavailable = false;
  let events: Event[] = [];
  if ((planning || comparing) && old.length) events = old;
  else {
    try {
      const result = await recommend(prefs, locale, signal, true, query,
        turn.intent === "search" ? items => shortlist(items.map(i=>i.event),turn,Date.now()).length > 0 : undefined);
      events = result.items.map((p) => p.event);
      // Carry the catalog's exact article URL across local detail follow-ups.
      // Never use model-provided IDs or a source from a different event.
      if (turn.intent === "search") {
        const sources = new Map<string, string>();
        for (const { origin, persisted, event } of result.items) {
          if (origin !== "catalog" || !persisted || event.officialUrl !== null)
            continue;
          const proof = event.evidence.find(
            (e) => e.claim === "event_identity" && e.sourceType === "secondary",
          );
          if (proof) sources.set(event.id, proof.url);
        }
        reports = sources;
      }
      incomplete = result.incomplete;
      issue = result.issue;
      names.push("recommend_events");
    } catch (error) {
      signal.throwIfAborted();
      if (turn.wheelchair || turn.near || prior?.privateList) throw error;
      unavailable = true;
    }
  }
  let picks = shortlist(events, turn, Date.now(), reports);
  if (
    !picks.length &&
    !turn.wheelchair &&
    !turn.near &&
    !prior?.privateList &&
    !((planning || comparing) && old.length)
  ) {
    try {
      const more = await model(true);
      issue = searchIssue(more.warnings) ?? issue;
      // Only the server's deterministic empty-price response can carry this
      // note. Keep it outside selection, comparison and planning context.
      if (!more.events.length && more.warnings.includes("UNPRICED_SCHEDULES_ONLY") &&
          more.evidence.length && turn.intent === "search" && turn.maxBudget &&
          !turn.freeOnly && !turn.paidOnly && !turn.evening && !turn.ticketType) {
        return {question,response:more,local:{turn,events:[]}};
      }
      reports = undefined;
      picks = shortlist(more.events, turn, Date.now());
      names.push(
        ...more.toolTrace
          .filter((s) => s.status === "completed")
          .map((s) => s.name),
      );
    } catch (error) {
      signal.throwIfAborted();
      if (unavailable || !events.length) throw error;
      incomplete = true;
    }
  }
  const notice = searchNotice(issue ?? (unavailable ? "unavailable" : incomplete ? "partial" : undefined), locale==="vi");
  if (comparing) {
    picks = compareEvents(picks, turn.count);
    if (!picks.length)
      return hold(
        t(
          notice || "Cần ít nhất hai lịch có nguồn để so sánh.",
          notice || "At least two sourced events are needed to compare.",
        ),
      );
    names.push("compare_events");
  }
  const result = picks.map((p) => p.event);
  // Planning operations run in the panel as the user adjusts estimates.
  // Do not claim tool calls here before the panel has run.
  const intro = !result.length
    ? notice || miss
    : comparing
      ? t("So sánh các suất đã chọn", "Compare these dates")
      : planning
        ? t("Lịch trình gợi ý", "Suggested itinerary")
        : t("Lịch phù hợp", "Matching dates");
  const answer = [
    intro,
    turn.city,
    oceanPark(turn.near ?? ""),
    [turn.dateFrom, turn.dateTo].filter(Boolean).join(" – "),
    turn.freeOnly ? t("Miễn phí", "Free") : null,
    turn.near
      ? t(
          "Đối chiếu tên địa điểm, chưa có khoảng cách từ vị trí của bạn.",
          "Matched by venue name. Distance from you is unknown.",
        )
      : null,
    result.length && notice ? [t("Kết quả chưa đầy đủ.", "Partial results."), notice].join(" ") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return done(
    answer,
    result,
    names,
    result,
    undefined,
    !!prior?.privateList && events === old,
  );
}
