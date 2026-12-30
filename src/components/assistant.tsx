"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Sparkles,
  Send,
  ShieldCheck,
  Search,
  Wallet,
  Accessibility,
  CircleHelp,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { API_PATHS, type AssistantResponse } from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { apiRequest, jsonBody } from "@/lib/api";
import { Personalize } from "./personalize";
import styles from "./personalization.module.css";
import { isDiscoveryVisible } from "@/lib/event-lifecycle";
import { useConcertClock } from "@/lib/concert-clock";
import { cacheEvents } from "@/lib/event-cache";
import { isAssistant } from "@/lib/validate";
import {
  assistantRequest,
  MAX_ASSISTANT_MESSAGE,
} from "@/lib/assistant-history";
import {
  Busy,
  ErrorNotice,
  EventCard,
  PageHeading,
  Sources,
  Warnings,
} from "./common";
interface Turn {
  question: string;
  response: AssistantResponse;
}
export function Assistant() {
  const { locale, t } = useI18n();
  const clock = useConcertClock();
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [error, setError] = useState<unknown>(null);
  const visibleTurns = turns.map(({ question, response }) => {
    const expired = new Set(
      response.events
        .filter((e) => !isDiscoveryVisible(e, clock))
        .map((e) => e.id),
    );
    if (!expired.size) return { question, response };
    return {
      question,
      response: {
        ...response,
        events: response.events.filter((e) => !expired.has(e.id)),
        suggestedActions: response.suggestedActions.filter(
          (a) => !a.eventId || !expired.has(a.eventId),
        ),
      },
    };
  });
  const prompts = [
    {
      icon: Search,
      label: t("Workshop miễn phí", "Free workshops"),
      text: t(
        "Tìm workshop công nghệ miễn phí tại Hà Nội trong tuần tới.",
        "Find free technology workshops in Hanoi next week.",
      ),
    },
    {
      icon: Wallet,
      label: t("Ngân sách 100k", "100k VND budget"),
      text: t(
        "Tìm hội chợ việc làm ở Hà Nội, tổng ngân sách gồm đi lại không quá 100.000 đồng.",
        "Find career fairs in Hanoi with a total budget including transport under VND 100,000.",
      ),
    },
    {
      icon: Accessibility,
      label: t("Tiếp cận xe lăn", "Wheelchair access"),
      text: t(
        "Tìm hoạt động cộng đồng ở Hà Nội có thông tin tiếp cận xe lăn được xác minh.",
        "Find community events in Hanoi with sourced wheelchair accessibility information.",
      ),
    },
  ];
  async function send(text: string) {
    const question = text.trim().slice(0, MAX_ASSISTANT_MESSAGE);
    if (!question || pending) return;
    setPending(true);
    setPendingQuestion(question);
    const draft = message;
    setMessage("");
    setError(null);
    try {
      const response = await apiRequest(
        API_PATHS.assistant,
        isAssistant,
        jsonBody(assistantRequest(question, turns, locale)),
      );
      cacheEvents(response.events);
      setTurns((old) => [...old, { question, response }]);
      setPendingQuestion("");
    } catch (e) {
      setError(e);
      // Preserve edits made while the request was in flight.
      setMessage((current) => current || draft || question);
    } finally {
      setPending(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(message);
  }
  return (
    <div className={styles.assistant}>
      <PageHeading
        label={t("Khám phá thông minh", "Intelligent discovery")}
        title={t("Trợ lý AI", "AI Assistant")}
        description={t(
          "Hỏi về sự kiện, đăng ký, chi phí và khả năng tiếp cận. Câu trả lời cần có nguồn.",
          "Ask about events, registration, costs and accessibility. Answers need evidence.",
        )}
        action={
          <div className={styles.actions}>
            <Personalize
              onAsk={
                pending || message.trim()
                  ? undefined
                  : (title) => {
                      setMessage(
                        t("Cho tôi biết thêm về ", "Tell me more about ") +
                          title.slice(0, 300),
                      );
                      requestAnimationFrame(() =>
                        document.getElementById("message")?.focus(),
                      );
                    }
              }
            />
            <button
              disabled={pending || (!turns.length && !message && !error)}
              type="button"
              className="button secondary"
              onClick={() => {
                setTurns([]);
                setMessage("");
                setError(null);
                setPendingQuestion("");
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
              {t("Xóa hội thoại", "Clear chat")}
            </button>
          </div>
        }
      />
      <div className="assistant-grid">
        <section
          className="panel chat-panel"
          aria-label={t("Hội thoại", "Conversation")}
        >
          <div className="chat-header">
            <span className="chat-avatar">
              <Sparkles size={22} aria-hidden="true" />
            </span>
            <div>
              <strong>EventLink AI</strong>
              <small>
                {t(
                  "Trợ lý tìm kiếm có nguồn",
                  "Source-backed discovery assistant",
                )}
              </small>
            </div>
          </div>
          <p id="assistant-privacy" className="chat-privacy muted">
            {t(
              "Nội dung chat, điều kiện tìm kiếm và kết quả công cụ công khai rút gọn được gửi đến dịch vụ AI đã cấu hình. Không nhập mật khẩu, API key hoặc thông tin nhạy cảm. Xóa hội thoại chỉ xóa nội dung trong giao diện này.",
              "Chat, search constraints and compact public tool results are sent to the configured AI inference service. Do not enter passwords, API keys or sensitive information. Clear chat removes content from this interface only.",
            )}
          </p>
          <div className="chat-history" aria-live="polite">
            {!turns.length && !pending && !error && (
              <div className="chat-welcome">
                <div className="welcome-mark">
                  <Sparkles size={32} aria-hidden="true" />
                </div>
                <h2>
                  {t(
                    "Bạn đang tìm cơ hội gì?",
                    "What opportunity are you looking for?",
                  )}
                </h2>
                <p>
                  {t(
                    "Cho chúng tôi biết thành phố, thời gian, ngân sách và điều kiện tiếp cận của bạn.",
                    "Tell me your city, dates, budget and access needs.",
                  )}
                </p>
                <div className="prompt-grid">
                  {prompts.map(({ icon: Icon, label, text }) => (
                    <button
                      key={label}
                      type="button"
                      className="prompt-card"
                      onClick={() => void send(text)}
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span>{label}</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {visibleTurns.map(({ question, response }, index) => (
              <div className="chat-turn" key={index}>
                <div className="user-bubble">{question}</div>
                <div className="assistant-bubble">
                  <div className="message-author">
                    <Sparkles size={17} aria-hidden="true" /> EventLink AI
                  </div>
                  <p className="answer-text">{response.answer}</p>
                  {response.events.length <
                    turns[index].response.events.length && (
                    <p className="muted">
                      {t(
                        "Đã ẩn sự kiện hết hạn.",
                        "Expired events are hidden.",
                      )}
                    </p>
                  )}
                  <Warnings warnings={response.warnings} />
                  {response.toolTrace.length > 0 && (
                    <details className="trace">
                      <summary>
                        {t(
                          "Các bước công cụ được báo cáo",
                          "Reported tool steps",
                        )}
                      </summary>
                      <ul>
                        {response.toolTrace.map((step, i) => (
                          <li key={i}>
                            <strong>{step.name}</strong> · {step.status}
                            {step.detail && <p>{step.detail}</p>}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {response.events.length > 0 && (
                    <div className="event-grid chat-events">
                      {response.events.map((e) => (
                        <EventCard
                          key={e.id}
                          event={e}
                          persistedEventIds={response.persistedEventIds}
                        />
                      ))}
                    </div>
                  )}
                  <Sources evidence={response.evidence} />
                  {response.suggestedActions.length > 0 && (
                    <div className="action-row">
                      {response.suggestedActions.map((a, i) =>
                        a.eventId &&
                        ["view_event", "watch_event", "plan_trip"].includes(
                          a.type,
                        ) ? (
                          <Link
                            className="button secondary small"
                            key={i}
                            href={
                              a.type === "plan_trip"
                                ? "/planner?eventId=" +
                                  encodeURIComponent(a.eventId)
                                : "/events/" + encodeURIComponent(a.eventId)
                            }
                          >
                            {a.label}
                          </Link>
                        ) : a.type === "search" ? (
                          <button
                            type="button"
                            className="button secondary small"
                            key={i}
                            disabled={pending}
                            onClick={() => void send(a.keyword ?? a.label)}
                          >
                            {a.label}
                          </button>
                        ) : null,
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {(pending || Boolean(error)) && pendingQuestion && (
              <div className="user-bubble">{pendingQuestion}</div>
            )}
            {pending && (
              <Busy
                label={t(
                  "Đang chờ phản hồi AI…",
                  "Waiting for the AI response…",
                )}
              />
            )}
            {Boolean(error) && (
              <>
                <ErrorNotice
                  context="assistant"
                  error={error}
                  onRetry={() => void send(pendingQuestion)}
                />
                <Personalize catalogOnly />
              </>
            )}
          </div>
          <form className="chat-composer" onSubmit={submit}>
            <label className="sr-only" htmlFor="message">
              {t("Tin nhắn cho AI", "Message to AI")}
            </label>
            <textarea
              aria-describedby="assistant-privacy"
              id="message"
              rows={2}
              maxLength={MAX_ASSISTANT_MESSAGE}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t(
                "Ví dụ: Workshop miễn phí ở Hà Nội cuối tuần này…",
                "Example: Free workshops in Hanoi this weekend…",
              )}
            />
            <button
              className="button primary send-button"
              type="submit"
              disabled={pending || !message.trim()}
            >
              <Send size={19} aria-hidden="true" />
              <span>{t("Gửi", "Send")}</span>
            </button>
          </form>
          <p className="chat-disclaimer">
            {t(
              "AI có thể thiếu dữ liệu. Xác minh nguồn trước khi ra quyết định.",
              "AI may have incomplete data. Verify sources before making a decision.",
            )}
          </p>
        </section>
        <aside className="aside-stack">
          <div className="panel">
            <ShieldCheck className="accent-icon" size={29} aria-hidden="true" />
            <h3>{t("Thông tin có căn cứ", "Evidence first")}</h3>
            <p className="muted">
              {t(
                "Thông tin vé và khả năng tiếp cận được trình bày cùng nguồn, thời điểm kiểm tra hoặc trạng thái chưa xác minh.",
                "Ticket and accessibility information includes sources, timestamps or an unverified state.",
              )}
            </p>
          </div>
          <div className="panel">
            <CircleHelp className="accent-icon" size={26} aria-hidden="true" />
            <h3>{t("Hỏi cụ thể hơn", "Ask a better question")}</h3>
            <ul className="tips">
              <li>{t("Thành phố và thời gian", "City and date range")}</li>
              <li>{t("Ngân sách tối đa", "Maximum budget")}</li>
              <li>{t("Nhu cầu tiếp cận", "Accessibility needs")}</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
