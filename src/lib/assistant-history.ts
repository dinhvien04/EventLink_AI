import type {
  AssistantRequest,
  ChatMessage,
  Locale,
} from "../contracts/eventlink.ts";
// Lead's server accepts message <= 2000, each history item <= 2500,
// 12 alternating history messages, <=14000 characters and <=24576 JSON bytes.
export const MAX_ASSISTANT_MESSAGE = 2000;
export function assistantRequest(
  message: string,
  turns: {
    local?: { turn: { reset?: boolean } };
    question: string;
    response: { answer: string };
  }[],
  locale: Locale,
): AssistantRequest {
  let history: ChatMessage[] = [];
  const request = { message: message.trim(), locale, history };
  // The reset and local-only turns (including watchlist data) never leave the panel.
  const boundary = turns.findLastIndex((t) => t.local?.turn.reset);
  const recent = turns
    .slice(boundary + 1)
    .filter((t) => !t.local)
    .slice(-6);
  for (let i = recent.length - 1; i >= 0; i--) {
    const pair: ChatMessage[] = [
      { role: "user", content: recent[i].question.trim().slice(0, 2500) },
      {
        role: "assistant",
        content: recent[i].response.answer.trim().slice(0, 2500),
      },
    ];
    if (pair.some((m) => !m.content)) break;
    const proposed = [...pair, ...history];
    if (
      proposed.reduce((total, m) => total + m.content.length, 0) > 14000 ||
      new TextEncoder().encode(
        JSON.stringify({ ...request, history: proposed }),
      ).length > 24000
    )
      break;
    history = proposed;
  }
  return { ...request, history };
}
