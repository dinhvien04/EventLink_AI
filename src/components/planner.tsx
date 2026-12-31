"use client";
import { takeDraft } from "@/lib/trip-draft";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Wallet,
  Bus,
  Ticket,
  Utensils,
  Clock3,
  Calculator,
  ArrowRight,
} from "lucide-react";
import {
  API_PATHS,
  type PlannerResponse,
  type TravelMode,
  type CostInput,
} from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { useCachedEvent } from "@/lib/event-cache";
import { money, parseAmount, totalAmounts } from "@/lib/format";
import { apiRequest, jsonBody } from "@/lib/api";
import { isPlanner } from "@/lib/validate";
import {
  BasisBadge,
  Busy,
  ErrorNotice,
  PageHeading,
  Sources,
  Warnings,
} from "./common";
export function Planner({ eventId,fromConcierge }: { eventId?: string;fromConcierge?:boolean }) {
  const { locale, t } = useI18n();
  const event = useCachedEvent(eventId);
  const [budget, setBudget] = useState("100000");
  const [handoff,setHandoff]=useState<"waiting"|"applied"|"expired">("waiting");
  const [ticket, setTicket] = useState("");
  const [travel, setTravel] = useState("");
  const [itemize, setItemize] = useState(false);
  const [meals, setMeals] = useState("");
  const [incidentals, setIncidentals] = useState("");
  const [extra, setExtra] = useState("");
  const [minutes, setMinutes] = useState("");
  const [mode, setMode] = useState<TravelMode>("public_transport");
  const [access, setAccess] = useState("");
  const [response, setResponse] = useState<PlannerResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const values = [
    {
      color: "#d1ff4d",
      label: t("Vé / đăng ký", "Ticket / registration"),
      value: ticket,
      set: setTicket,
      icon: Ticket,
    },
    {
      color: "#6adce8",
      label: t("Đi lại khứ hồi", "Round-trip travel"),
      value: travel,
      set: setTravel,
      icon: Bus,
    },
    ...(itemize ? [{
      color: "#ff92cc",
      label: t("Ăn uống", "Meals"),
      value: meals,
      set: setMeals,
      icon: Utensils,
    }] : []),
    {
      color: "#ffc277",
      label: itemize ? t("Phát sinh", "Incidentals") : t("Chi phí khác", "Other expenses"),
      value: itemize ? incidentals : extra,
      set: itemize ? setIncidentals : setExtra,
      icon: Wallet,
    },
  ];
  const local = totalAmounts(values.map((v) => parseAmount(v.value)));
  const limit = parseAmount(budget);
  const remaining =
    limit !== null && local.total !== null ? limit - local.total : null;
  const invalidate = () => {
    setResponse(null);
    setError(null);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setResponse(null);
    const costs: CostInput[] = values.map((v) => ({
      label: v.label,
      amount: parseAmount(v.value),
      basis: parseAmount(v.value) === null ? "unknown" : "user_recorded",
    }));
    try {
      setResponse(
        await apiRequest(
          API_PATHS.planner,
          isPlanner,
          jsonBody({
            eventId: event?.id ?? eventId,
            budget: limit,
            currency: "VND",
            travelMode: mode,
            costs,
            travelMinutes: parseAmount(minutes),
            accessConstraints: access.trim() ? [access.trim()] : [],
            locale,
          }),
        ),
      );
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <PageHeading
        label={t("Chuẩn bị chuyến đi", "Attendance planning")}
        title={t("Lập ngân sách", "Budget planner")}
        description={t(
          "Biết trước chi phí vé, đi lại và các khoản phát sinh. Dữ liệu còn thiếu không được tính thành 0.",
          "Understand tickets, travel and extra costs before leaving. Missing amounts are never treated as zero.",
        )}
      />
      {eventId && (
        <div className="notice neutral">
          <Ticket size={20} aria-hidden="true" />
          <p>
            {event
              ? t("Sự kiện: ", "Event: ") + event.title
              : t(
                  "Sự kiện chưa có trong bộ nhớ phiên. Bạn vẫn có thể nhập chi phí dự kiến.",
                  "The event is not in this session cache. You can still enter expected costs.",
                )}
            {event && (
              <Link
                href={"/events/" + encodeURIComponent(event.id)}
                className="text-button"
              >
                {t("Xem chi tiết", "View details")}
              </Link>
            )}
          </p>
        </div>
      )}
      <div className="planner-grid">
        <form className="panel planner-form" onSubmit={submit}>
          <h2>{t("Chi phí dự kiến của bạn", "Your expected expenses")}</h2>
          <p className="muted">
            {t(
              "Nhập số tiền VND. Để trống nếu chưa rõ; nhập 0 nếu thật sự không mất phí.",
              "Enter VND amounts. Leave blank when unknown; type 0 only if genuinely free.",
            )}
          </p>
          {fromConcierge&&eventId&&<div className="notice neutral">
            {handoff==="waiting"?<button type="button" disabled={pending} className="button secondary" onClick={()=>{
              const draft=takeDraft(eventId);
              if(!draft){setHandoff("expired");return}
              const display=(v?:number|null)=>v==null?"":String(v);
              setTicket(display(draft.tickets));setTravel(display(draft.travel));setItemize(true);setMeals(display(draft.food));setIncidentals("");setBudget(display(draft.budget));
              invalidate();setHandoff("applied");
            }}>{t("Điền dự toán nhóm từ Trợ lý","Use group estimate from Assistant")}</button>:handoff==="applied"?t("Các khoản là tổng của nhóm cho cả lịch trình. Sự kiện liên kết là điểm đầu. Kiểm tra lại trước khi gửi.","These estimates cover the entire group itinerary. The linked event is the first stop. Review before sending."):t("Dự toán đã hết hạn. Hãy lập lại trong Trợ lý.","Estimate expired. Rebuild it in Assistant.")}
          </div>}
          <fieldset disabled={pending} className="form-fields">
            <label className="field">
              <span>
                <Wallet size={17} aria-hidden="true" />
                {t("Ngân sách tối đa (VND)", "Maximum budget (VND)")}
              </span>
              <input
                type="number"
                min="0"
                max="1000000000"
                value={budget}
                onChange={(e) => {
                  setBudget(e.target.value);
                  invalidate();
                }}
                placeholder="100000"
              />
            </label>
            {values.map(({ label, value, set, icon: Icon }) => (
              <label className="field" key={label}>
                <span>
                  <Icon size={17} aria-hidden="true" />
                  {label} (VND)
                </span>
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  value={value}
                  onChange={(e) => {
                    set(e.target.value);
                    invalidate();
                  }}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
            ))}
            <div className="split-costs">
              <button type="button" className="button secondary" aria-pressed={itemize}
                onClick={() => { setItemize(!itemize); invalidate(); }}>
                <Utensils size={16} aria-hidden="true" />
                {t("Tách tiền ăn và phát sinh", "Itemize meals and incidentals")}
              </button>
              <small>{itemize
                ? t("Hai khoản này thay cho chi phí khác. Để trống nếu chưa rõ.", "These replace other expenses. Leave unknown amounts blank.")
                : t("Chi phí khác gồm ăn uống và phát sinh.", "Other expenses include meals and incidentals.")}</small>
            </div>
            <div className="field-pair">
              <label className="field">
                {t("Phương tiện", "Travel mode")}
                <select
                  value={mode}
                  onChange={(e) => {
                    setMode(e.target.value as TravelMode);
                    invalidate();
                  }}
                >
                  <option value="public_transport">
                    {t("Phương tiện công cộng", "Public transport")}
                  </option>
                  <option value="walking">{t("Đi bộ", "Walking")}</option>
                  <option value="bicycle">{t("Xe đạp", "Bicycle")}</option>
                  <option value="motorbike">{t("Xe máy", "Motorbike")}</option>
                  <option value="car">{t("Ô tô", "Car")}</option>
                  <option value="other">{t("Khác", "Other")}</option>
                </select>
              </label>
              <label className="field">
                <span>
                  <Clock3 size={17} aria-hidden="true" />
                  {t("Thời gian đi lại (phút)", "Travel time (minutes)")}
                </span>
                <input
                  type="number"
                  min="0"
                  max="10080"
                  step="1"
                  value={minutes}
                  onChange={(e) => {
                    setMinutes(e.target.value);
                    invalidate();
                  }}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
            </div>
            <label className="field">
              {t(
                "Nhu cầu tiếp cận (tùy chọn)",
                "Accessibility needs (optional)",
              )}
              <input
                maxLength={200}
                value={access}
                onChange={(e) => {
                  setAccess(e.target.value);
                  invalidate();
                }}
                placeholder={t(
                  "Ví dụ: lối vào cho xe lăn",
                  "E.g. wheelchair entrance",
                )}
              />
            </label>
          </fieldset>
          <button type="submit" className="button primary" disabled={pending}>
            <Calculator size={18} aria-hidden="true" />
            {pending
              ? t("Đang lập kế hoạch…", "Planning…")
              : t("Tạo kế hoạch với dịch vụ", "Create plan with service")}
          </button>
        </form>
        <div className="aside-stack">
          <section className="budget-card">
            <span className="hero-pill">
              {t(
                "Tính tại thiết bị · không phải giá trực tiếp",
                "On-device estimate · not live prices",
              )}
            </span>
            <h2>{t("Tổng chi phí dự tính", "Estimated total cost")}</h2>
            <div className="budget-total">
              {money(local.total, "VND", locale)}
            </div>
            {local.unknownCount > 0 ? (
              <p>
                {t("Còn ", "Still ")}
                {local.unknownCount}{" "}
                {t(
                  "khoản chưa rõ. Tổng phần đã nhập:",
                  "unknown items. Known subtotal:",
                )}{" "}
                <strong>{money(local.partial, "VND", locale)}</strong>
              </p>
            ) : (
              <p>
                {t(
                  "Dựa trên các khoản bạn tự nhập, chưa xác minh từ nguồn.",
                  "Based on your inputs, not source-verified.",
                )}
              </p>
            )}
            {local.partial !== null && local.partial > 0 && (
              <figure className="cost-figure">
                <figcaption>{t("Phân bổ phần đã nhập", "Breakdown of known costs")}</figcaption>
                <div aria-hidden="true">
                  {values.map(v => {
                    const amount = parseAmount(v.value);
                    return amount ? <span key={v.label} style={{flexGrow: amount, backgroundColor: v.color}} /> : null;
                  })}
                </div>
              </figure>
            )}
            <div className="budget-divider" />
            <dl className="budget-breakdown">
              {values.map((v) => (
                <div key={v.label}>
                  <dt><i aria-hidden="true" style={{backgroundColor: v.color}} />{v.label}</dt>
                  <dd>{money(parseAmount(v.value), "VND", locale)}</dd>
                </div>
              ))}
              <div>
                <dt>{t("Ngân sách", "Budget")}</dt>
                <dd>{money(limit, "VND", locale)}</dd>
              </div>
            </dl>
            {remaining === null && local.partial !== null && limit !== null && local.partial > limit && (
              <div className="budget-result over" role="status">
                {t("Đã vượt ngân sách ít nhất ", "Over budget by at least ")}
                {money(local.partial - limit, "VND", locale)}
              </div>
            )}
            {remaining !== null ? (
              <div className={"budget-result " + (remaining < 0 ? "over" : "")}>
                {remaining < 0
                  ? t("Vượt ngân sách", "Over budget")
                  : t("Còn lại", "Remaining")}
                : <strong>{money(Math.abs(remaining), "VND", locale)}</strong>
                {remaining >= 0 && limit !== null && limit > 0 && (
                  <progress
                    max={limit}
                    value={Math.min(limit, local.total ?? 0)}
                    aria-label={t("Mức sử dụng ngân sách", "Budget usage")}
                  />
                )}
              </div>
            ) : (
              <p className="muted-light">
                {t(
                  "Chưa thể xác định số tiền còn lại khi thiếu chi phí hoặc ngân sách.",
                  "Remaining budget is unknown until costs and budget are complete.",
                )}
              </p>
            )}
          </section>
          <section className="panel">
            <h3>{t("Đo tác động của lựa chọn", "Measure your choices")}</h3>
            <p className="muted">
              {t(
                "So sánh kế hoạch này với chuyến đi dự kiến khác hoặc số liệu bạn tự ghi nhận.",
                "Compare your plan with another expected trip or self-recorded measurements.",
              )}
            </p>
            <Link href="/impact" className="text-button">
              {t("Mở Resource Impact", "Open Resource Impact")}{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
      {pending && (
        <div className="panel">
          <Busy />
        </div>
      )}
      {Boolean(error) && <ErrorNotice error={error} />}
      {response && (
        <section className="panel planner-result" aria-live="polite">
          <h2>{t("Kế hoạch từ dịch vụ", "Plan from the service")}</h2>
          <Warnings warnings={response.warnings} />
          <dl className="item-list">
            {response.items.map((item, i) => (
              <div key={i}>
                <dt>
                  {item.label} <BasisBadge basis={item.basis} />
                </dt>
                <dd>{money(item.amount, response.currency, locale)}</dd>
              </div>
            ))}
          </dl>
          <div className="field-pair">
            <div>
              <small>{t("Tổng đầy đủ", "Complete total")}</small>
              <h3>{money(response.total, response.currency, locale)}</h3>
            </div>
            <div>
              <small>{t("Tổng phần đã biết", "Known subtotal")}</small>
              <h3>{money(response.partialTotal, response.currency, locale)}</h3>
            </div>
            <div>
              <small>{t("Ngân sách còn lại", "Remaining budget")}</small>
              <h3>
                {money(response.remainingBudget, response.currency, locale)}
              </h3>
            </div>
            <div>
              <small>{t("Thời gian", "Travel time")}</small>
              <h3>
                {response.travelMinutes === null
                  ? t("Chưa rõ", "Unknown")
                  : response.travelMinutes + " " + t("phút", "min")}
              </h3>
            </div>
          </div>
          {response.unknowns.length > 0 && (
            <div className="notice caution">
              <ul>
                {response.unknowns.map((unknown, i) => (
                  <li key={i}>{unknown}</li>
                ))}
              </ul>
            </div>
          )}
          {response.comparisons.length > 0 && (
            <>
              <h3>{t("Phương án thay thế", "Alternatives")}</h3>
              {response.comparisons.map((c, i) => (
                <div className="item-row" key={i}>
                  <span>
                    {c.label} <BasisBadge basis={c.basis} />
                  </span>
                  <span>
                    {money(c.amount, response.currency, locale)} ·{" "}
                    {c.travelMinutes ?? t("Chưa rõ", "Unknown")}{" "}
                    {c.travelMinutes !== null ? t("phút", "min") : ""}
                  </span>
                </div>
              ))}
            </>
          )}
          <Sources evidence={response.evidence} />
        </section>
      )}
    </>
  );
}
