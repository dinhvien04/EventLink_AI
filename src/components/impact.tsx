"use client";
import {Toast} from "./feedback";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDownUp,
  ChartNoAxesCombined,
  Clock3,
  Pencil,
  Save,
  Trash2,
  Wallet,
} from "lucide-react";
import {
  API_PATHS,
  type ImpactBasis,
  type ImpactInput,
  type ImpactRecord,
} from "@/contracts/eventlink";
import { useI18n } from "@/i18n/locale";
import { apiRequest } from "@/lib/api";
import { difference, money, parseAmount } from "@/lib/format";
import { isDeletion, isImpactList, isImpactResponse } from "@/lib/validate";
import { BasisBadge, Busy, Empty, ErrorNotice, PageHeading } from "./common";
export function Impact() {
  const { locale, t } = useI18n();
  const [baseLabel, setBaseLabel] = useState("");
  const [baseCost, setBaseCost] = useState("");
  const [baseTime, setBaseTime] = useState("");
  const [compareLabel, setCompareLabel] = useState("");
  const [compareCost, setCompareCost] = useState("");
  const [compareTime, setCompareTime] = useState("");
  const [basis, setBasis] = useState<ImpactBasis>("estimated");
  const [consent, setConsent] = useState(false);
  const [records, setRecords] = useState<ImpactRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(API_PATHS.impact, isImpactList, { signal: controller.signal })
      .then((d) => {
        if (!controller.signal.aborted) setRecords(d.records);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  const costDiff = difference(parseAmount(baseCost), parseAmount(compareCost));
  const timeDiff = difference(parseAmount(baseTime), parseAmount(compareTime));
  const costText =
    costDiff === null
      ? t("Chưa rõ", "Unknown")
      : (costDiff > 0 ? "+" : costDiff < 0 ? "−" : "") +
        money(Math.abs(costDiff), "VND", locale);
  const timeText =
    timeDiff === null
      ? t("Chưa rõ", "Unknown")
      : (timeDiff > 0 ? "+" : timeDiff < 0 ? "−" : "") +
        Math.abs(timeDiff) +
        " " +
        t("phút", "min");
  function reset() {
    setEditing(null);
    setConsent(false);
    setBaseLabel("");
    setBaseCost("");
    setBaseTime("");
    setCompareLabel("");
    setCompareCost("");
    setCompareTime("");
    setBasis("estimated");
  }
  function edit(r: ImpactRecord) {
    setEditing(r.id);
    setBaseLabel(r.baseline.label);
    setBaseCost(r.baseline.cost === null ? "" : String(r.baseline.cost));
    setBaseTime(r.baseline.minutes === null ? "" : String(r.baseline.minutes));
    setCompareLabel(r.comparison.label);
    setCompareCost(r.comparison.cost === null ? "" : String(r.comparison.cost));
    setCompareTime(
      r.comparison.minutes === null ? "" : String(r.comparison.minutes),
    );
    setBasis(r.basis);
    setConsent(false);
    setMutationError(null);
    setMessage("");
    document.getElementById("impact-form")?.scrollIntoView({ block: "start" });
  }
  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      setRecords((await apiRequest(API_PATHS.impact, isImpactList)).records);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!consent || saving) return;
    const body: ImpactInput = {
      currency: "VND",
      baseline: {
        label: baseLabel.trim() || t("Phương án gốc", "Baseline"),
        cost: parseAmount(baseCost),
        minutes: parseAmount(baseTime),
      },
      comparison: {
        label: compareLabel.trim() || t("Phương án đã chọn", "Chosen option"),
        cost: parseAmount(compareCost),
        minutes: parseAmount(compareTime),
      },
      basis,
    };
    setSaving(true);
    setMutationError(null);
    setMessage("");
    try {
      const result = await apiRequest(
        API_PATHS.impact +
          (editing ? "?id=" + encodeURIComponent(editing) : ""),
        isImpactResponse,
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) },
      );
      setError(null);
      setLoading(false);
      setRecords((old) => [
        result.record,
        ...old.filter((x) => x.id !== result.record.id),
      ]);
      setMessage(
        t(
          "Dịch vụ xác nhận đã lưu.",
          "The service confirmed the record was saved.",
        ),
      );
      reset();
    } catch (err) {
      setMutationError(err);
    } finally {
      setSaving(false);
    }
  }
  async function remove(id: string) {
    setSaving(true);
    setMutationError(null);
    try {
      const result = await apiRequest(
        API_PATHS.impact + "?id=" + encodeURIComponent(id),
        isDeletion,
        { method: "DELETE" },
      );
      if (result.deleted && result.id === id) {
        setRecords((old) => old.filter((r) => r.id !== id));
        if (editing === id) reset();
        setMessage(t("Đã xóa bản ghi.", "Record deleted."));
      } else throw new Error("Deletion unconfirmed");
    } catch (e) {
      setMutationError(e);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeading
        label={t("Tác động tài nguyên", "Resource impact")}
        title={t("Mỗi lựa chọn tạo khác biệt", "Make every choice count")}
        description={t(
          "So sánh chi phí và thời gian giữa hai phương án bạn chọn. Theo dõi dự tính hoặc số liệu tự ghi nhận, không suy đoán tác động thực tế.",
          "Compare cost and time between two options you choose. Track estimates or self-reported observations, not inferred actual impact.",
        )}
      />
      <div className="impact-metrics">
        <div className="metric-card">
          <Wallet size={24} aria-hidden="true" />
          <span>{t("Chênh lệch chi phí", "Cost difference")}</span>
          <strong>{costText}</strong>
          <small>
            {t(
              "Phương án gốc trừ phương án so sánh",
              "Baseline minus comparison",
            )}
          </small>
        </div>
        <div className="metric-card">
          <Clock3 size={24} aria-hidden="true" />
          <span>{t("Chênh lệch thời gian", "Time difference")}</span>
          <strong>{timeText}</strong>
          <small>
            {t(
              "Dương: phương án so sánh tốn ít thời gian hơn",
              "Positive: comparison takes less time",
            )}
          </small>
        </div>
        <div className="metric-card basis-card">
          <ChartNoAxesCombined size={24} aria-hidden="true" />
          <span>{t("Cơ sở đo lường", "Measurement basis")}</span>
          <BasisBadge basis={basis} />
          <small>
            {t(
              "Không phải thống kê tác động cộng đồng.",
              "Not community-wide impact statistics.",
            )}
          </small>
        </div>
      </div>
      <section className="panel">
        <form id="impact-form" onSubmit={save}>
          <div className="section-heading">
            <div>
              <h2>
                {editing
                  ? t("Chỉnh sửa bản ghi", "Edit record")
                  : t("So sánh hai phương án", "Compare two options")}
              </h2>
              <p>
                {t(
                  "Số liệu tự nhập được tính trên thiết bị; chỉ gửi khi bạn đồng ý lưu.",
                  "Your inputs are calculated on-device; submitted only when you consent to saving.",
                )}
              </p>
            </div>
            <ArrowDownUp size={23} aria-hidden="true" />
          </div>
          <fieldset disabled={saving} className="impact-columns">
            <div className="comparison-panel">
              <h3>{t("Phương án gốc", "Baseline")}</h3>
              <label className="field">
                {t("Mô tả", "Description")}
                <input
                  maxLength={120}
                  value={baseLabel}
                  onChange={(e) => setBaseLabel(e.target.value)}
                  placeholder={t(
                    "Ví dụ: Chuyến đi dự định",
                    "E.g. original planned trip",
                  )}
                />
              </label>
              <label className="field">
                {t("Chi phí (VND)", "Cost (VND)")}
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  value={baseCost}
                  onChange={(e) => setBaseCost(e.target.value)}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
              <label className="field">
                {t("Thời gian (phút)", "Time (minutes)")}
                <input
                  type="number"
                  min="0"
                  max="10080"
                  value={baseTime}
                  onChange={(e) => setBaseTime(e.target.value)}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
            </div>
            <div className="comparison-panel compare">
              <h3>{t("Phương án so sánh", "Comparison")}</h3>
              <label className="field">
                {t("Mô tả", "Description")}
                <input
                  maxLength={120}
                  value={compareLabel}
                  onChange={(e) => setCompareLabel(e.target.value)}
                  placeholder={t(
                    "Ví dụ: Workshop gần nhà",
                    "E.g. a nearby workshop",
                  )}
                />
              </label>
              <label className="field">
                {t("Chi phí (VND)", "Cost (VND)")}
                <input
                  type="number"
                  min="0"
                  max="1000000000"
                  value={compareCost}
                  onChange={(e) => setCompareCost(e.target.value)}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
              <label className="field">
                {t("Thời gian (phút)", "Time (minutes)")}
                <input
                  type="number"
                  min="0"
                  max="10080"
                  value={compareTime}
                  onChange={(e) => setCompareTime(e.target.value)}
                  placeholder={t("Chưa rõ", "Unknown")}
                />
              </label>
            </div>
          </fieldset>
          <div className="impact-bottom">
            <label className="field">
              {t("Loại số liệu", "Measurement type")}
              <select
                value={basis}
                onChange={(e) => setBasis(e.target.value as ImpactBasis)}
              >
                <option value="estimated">
                  {t(
                    "Dự tính (chưa thực hiện)",
                    "Estimated (not yet observed)",
                  )}
                </option>
                <option value="user_recorded">
                  {t("Số liệu tự ghi nhận", "User-recorded observations")}
                </option>
                <option value="unknown">{t("Chưa xác định", "Unknown")}</option>
              </select>
            </label>
            <label className="check-line">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                {t(
                  "Tôi đồng ý lưu số liệu này cho phiên của mình.",
                  "I consent to saving these measurements for my session.",
                )}
              </span>
            </label>
            <div className="action-row">
              <button
                className="button primary"
                type="submit"
                disabled={!consent || saving}
              >
                <Save size={17} aria-hidden="true" />
                {saving
                  ? t("Đang lưu…", "Saving…")
                  : t("Lưu bản ghi", "Save record")}
              </button>
              {editing && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={reset}
                >
                  {t("Hủy chỉnh sửa", "Cancel edit")}
                </button>
              )}
            </div>
          </div>
        </form>
        <div className="notice neutral">
          <p>
            {t(
              "Phương pháp: lấy số liệu phương án gốc trừ phương án so sánh. Chênh lệch dương là ít chi phí/thời gian hơn; âm là nhiều hơn. Nếu thiếu một giá trị thì chênh lệch chưa rõ. Không coi dự tính là tiền đã tiết kiệm hoặc chuyến đi đã tránh được.",
              "Method: subtract the comparison from the baseline. Positive differences mean lower cost/time; negative means higher. Missing inputs yield unknown differences. Estimates do not prove actual money saved or trips avoided.",
            )}
          </p>
        </div>
        {Boolean(mutationError) && <ErrorNotice error={mutationError} />}
        {message && (
          <Toast className="notice success">{message}</Toast>
        )}
      </section>
      <section className="panel">
        <h2>{t("Bản ghi của bạn", "Your records")}</h2>
        {loading ? (
          <Busy />
        ) : error ? (
          <ErrorNotice error={error} onRetry={() => void refresh()} />
        ) : records.length === 0 ? (
          <Empty
            title={t("Chưa có bản ghi", "No saved records")}
            description={t(
              "Chỉ những bản ghi được dịch vụ xác nhận mới xuất hiện tại đây.",
              "Only records confirmed by the service appear here.",
            )}
          />
        ) : (
          <div className="record-list">
            {records.map((record) => (
              <article key={record.id} className="record-row">
                <div>
                  <h3>
                    {record.baseline.label} → {record.comparison.label}
                  </h3>
                  <BasisBadge basis={record.basis} />
                  <p>
                    {t("Chênh lệch", "Difference")}:{" "}
                    {money(record.costDifference, record.currency, locale)} ·{" "}
                    {record.timeDifference === null
                      ? t("Chưa rõ", "Unknown")
                      : record.timeDifference + " " + t("phút", "min")}
                  </p>
                  {record.caveats.map((c, i) => (
                    <small key={i}>{c}</small>
                  ))}
                </div>
                <div className="action-row">
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={saving}
                    onClick={() => edit(record)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    {t("Sửa", "Edit")}
                  </button>
                  <button
                    type="button"
                    className="button danger small"
                    disabled={saving}
                    onClick={() => void remove(record.id)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    {t("Xóa", "Delete")}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
