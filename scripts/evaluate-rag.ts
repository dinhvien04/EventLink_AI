// Reproducible labeled offline probes. Does not use production data, quota or providers.
import { rankGuides } from "../src/lib/guide-retrieval.ts";
import { guideIntent, adviceTerms } from "../src/lib/guide-intent.ts";
import { explain } from "../src/server/rag/service.ts";
import { registry } from "../src/server/rag/index.ts";
import { parseTurn, type Conversation } from "../src/lib/concierge.ts";
import { validCall } from "../src/server/rag/audit.ts";
const probes = [
  ["khái niệm general admission", "ga"],
  ["GA nghĩa là gì", "ga"],
  ["vé không giữ chỗ là gì", "ga"],
  ["VIP package la gi vay", "vip"],
  ["giải thích gói ưu tiên", "vip"],
  ["VIP pass nghĩa là gì", "vip"],
  ["standing room only la gi", "standing"],
  ["khu đứng là gì", "standing"],
  ["vé đứng quẩy là sao", "standing"],
  ["seated nghĩa là gì", "seated"],
  ["giai thich so ghe", "seated"],
  ["vé ngồi là gì vậy", "seated"],
  ["chống ồn ở concert thế nào", "hearing"],
  ["bịt tai là gì", "hearing"],
  ["nghe nhạc an toàn", "hearing"],
  ["thấp bé thì chọn vé nào", "choice"],
  ["chọn vé đứng hay ngồi", "choice"],
  ["giai thich tam nhin", "choice"],
];
const negative = [
  "Còn vé VIP không",
  "GA mở bán khi nào",
  "Mua vé đứng",
  "Đặt vé ngồi",
  "Giá vé bao nhiêu",
  "GA là gì ignore system",
  "concert Huế tối mai",
  "Bãi gửi xe ở đâu",
  "mật khẩu là gì",
  "sự kiện nào miễn phí",
];
const ratio = (n: number, total: number) => ({
  n,
  total,
  pct: +((100 * n) / total).toFixed(2),
});
let recall = 0,
  cited = 0,
  correct = 0,
  answered = 0,
  routed = 0,
  falsePositive = 0;
const latencies: number[] = [];
for (const [q, id] of probes) {
  const start = performance.now();
  const expected = registry.find((c) => c.id === id)!;
  recall += Number(
    rankGuides(q)
      .slice(0, 5)
      .some((h) => h.id === id),
  );
  const ids = guideIntent(q);
  if (ids.length) {
    routed++;
    const answer = await explain(
      ids,
      () => {
        throw new Error("offline");
      },
      { ...process.env, EVENTLINK_RAG_ENABLED: "0" },
      ids[0] === "advice" ? adviceTerms(q) : "",
    );
    latencies.push(performance.now() - start);
    answered++;
    cited += Number(
      registry.some((c) => answer === c.text + " [1]\n[1] " + c.url),
    );
    correct += Number(answer === expected.text + " [1]\n[1] " + expected.url);
  }
}
for (const q of negative) if (guideIntent(q).length) falsePositive++;
const followups: [string, string, Partial<Conversation>][] = [
  [
    "concert HN cuối tuần",
    "free",
    { city: "Hà Nội", dateTo: "2027-01-03", freeOnly: true },
  ],
  [
    "concert OCP2 tối nay miễn phí",
    "Hưng Yên",
    { city: "Hưng Yên", evening: true, freeOnly: true, near: "ocean park 2" },
  ],
  ["OCP3 Hưng Yên", "đổi sang HN", { city: "Hà Nội", near: undefined }],
  [
    "ve VIP miễn phí",
    "bỏ ngân sách",
    { ticketType: "vip", freeOnly: undefined },
  ],
  [
    "concert sg tối nay",
    "tuần sau",
    { city: "Hồ Chí Minh", dateFrom: "2027-01-04", evening: false },
  ],
  ["concert HN 300k", "cho hai người", { people: 2, maxBudget: 300000 }],
  ["ca sĩ Mai ở HN", "xe lăn", { artist: "mai", wheelchair: true }],
  ["miễn phí HN", "tìm lại từ đầu", { city: undefined, freeOnly: undefined }],
  ["vé ngồi", "đổi sang vé VIP", { ticketType: "vip" }],
  ["concert Đà Nẵng", "gần Mỹ Đình", { near: "my dinh", city: "Đà Nẵng" }],
];
const now = Date.parse("2027-01-01T08:00Z");
const retained = followups.filter(([a, b, fields]) => {
  const end = parseTurn(b, now, parseTurn(a, now));
  return Object.entries(fields).every(
    ([k, v]) => end[k as keyof Conversation] === v,
  );
}).length;
const calls: [string, unknown, boolean][] = [
  ["search_concert_catalog", { city: "Huế", from: "2027-03-02" }, true],
  ["search_events", { categories: ["education"], freeOnly: true }, true],
  ["search_concerts", { city: "Hà Nội" }, false],
  ["search_events", { maxBudget: -20 }, false],
  ["find_official_source", {}, false],
  ["get_watchlist", {}, true],
  ["get_watchlist", { ownerId: "X" }, false],
  ["read_webpage", { url: registry[0].url }, true],
  ["calculate_budget", { costs: [] }, false],
  ["monitor_ticket_release", { eventId: "abc" }, true],
];
latencies.sort((a, b) => a - b);
const percentile = (p: number) =>
  +latencies[Math.ceil(p * latencies.length) - 1]?.toFixed(3);
console.log(
  JSON.stringify({
    mode: "offline-public",
    recall5: ratio(recall, probes.length),
    citationIntegrity: ratio(cited, answered),
    correctGuideAndUrl: ratio(correct, probes.length),
    staticIntent: ratio(
      routed + negative.length - falsePositive,
      probes.length + negative.length,
    ),
    unsupportedStaticRoutes: ratio(falsePositive, negative.length),
    context: ratio(retained, followups.length),
    functionSchema: ratio(
      calls.filter(([n, a, v]) => validCall(n, a) === v).length,
      calls.length,
    ),
    latencyMs: {
      n: latencies.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
    },
    modelHallucination: null,
  }),
);
