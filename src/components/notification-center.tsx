"use client";
import Link from "next/link";
import { Bell, X, RefreshCw, Check, Settings2, Music2, ArrowUpRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/locale";
import { apiRequest, workspaceIsActive, ApiRequestError } from "@/lib/api";
import { applyInboxRead, inboxChangedEvent, inboxReadEvent, readReceipt, isNotificationInbox, isNotificationSettings, notificationPath } from "@/lib/notifications";
import { isNotificationReadFor } from "@/lib/notification-read";
import { artistKey, SMART_NOTIFICATION_KINDS, type NotificationInbox, type NotificationKind, type SmartNotificationKind } from "@/contracts/notifications";
import { dateTime, safeUrl } from "@/lib/format";
import { ErrorNotice } from "./common";

const labels: Record<NotificationKind, [string,string]> = {
  ARTIST_CONCERT_NEW: ["Concert mới trong danh mục của nghệ sĩ", "New catalog concert by followed artist"],
  SALE_UPCOMING: ["Concert sắp mở bán", "Upcoming ticket release"],
  SALE_OPEN: ["Đã ghi nhận mở bán", "Ticket sales observed open"],
  PRICE_CHANGED: ["Giá vé thay đổi", "Ticket price changed"],
  CONCERT_RESCHEDULED: ["Concert đổi lịch", "Concert rescheduled"],
  CONCERT_POSTPONED: ["Concert bị hoãn", "Concert postponed"],
  CONCERT_CANCELLED: ["Concert bị hủy", "Concert cancelled"],
  TICKET_SOLD_OUT: ["Đã ghi nhận hết vé", "Sold out observed"],
  TICKET_REOPENED: ["Đã ghi nhận có vé trở lại", "Tickets observed available again"],
  STATUS_CHANGED: ["Trạng thái vé thay đổi", "Ticket status changed"],
  RELEASE_CHANGED: ["Thông báo lịch mở bán", "Release announcement changed"],
  RELEASE_DUE: ["Nhắc lịch mở bán", "Announced release reminder"],
};
const valueLabel = (value: string, locale: "vi"|"en") => {
  const translations: Record<string,[string,string]> = {
    AVAILABLE_VERIFIED:["Có vé tại thời điểm kiểm tra","Available when checked"],
    SOLD_OUT:["Hết vé tại thời điểm kiểm tra","Sold out when checked"],
    UNKNOWN:["Chưa rõ","Unknown"],
    UPCOMING_RELEASE:["Chờ mở bán","Upcoming release"],
    ON_SALE_UNVERIFIED:["Đang bán, chưa rõ còn vé","On sale, inventory unknown"],
    CLOSED_OR_ENDED:["Đã đóng hoặc kết thúc","Closed or ended"],
    EventCancelled:["Đã hủy","Cancelled"], EventPostponed:["Đã hoãn","Postponed"],
    EventRescheduled:["Đổi lịch","Rescheduled"], EventScheduled:["Theo lịch","Scheduled"],
  };
  if (translations[value]) return translations[value][locale === "vi" ? 0 : 1];
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? dateTime(value, locale) : value;
};

export function NotificationCenter() {
  const { t, locale } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  const alive = useRef(true), lock = useRef(false);
  const [inbox, setInbox] = useState<NotificationInbox | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<"inbox"|"settings">("inbox"), [unreadOnly,setUnreadOnly] = useState(false);
  const [artist,setArtist] = useState("");
  const [status,setStatus] = useState("");
  const kindLabel = (kind: NotificationKind) => t(...labels[kind]);

  const refresh = useCallback(async (silent = false) => {
    if (lock.current || !workspaceIsActive()) return;
    lock.current = true;
    if (!silent) { setBusy(true); setError(null); }
    try {
      const data = await apiRequest(notificationPath,isNotificationInbox);
      if (alive.current && workspaceIsActive()) { setInbox(data); setError(null); }
    } catch (err) {
      if (alive.current && workspaceIsActive()) { setInbox(null); if (!silent) setError(err); }
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  },[]);
  useEffect(() => {
    alive.current = true;
    // A passive read never creates a workspace when no cookie exists.
    const initial = window.setTimeout(() => void refresh(true), 0);
    const sync = () => void refresh(true);
    const syncRead = (event: Event) => {
      const receipt = readReceipt(event);
      if (receipt && workspaceIsActive()) setInbox(old => old ? applyInboxRead(old, receipt) : old);
    };
    window.addEventListener(inboxChangedEvent,sync);
    window.addEventListener(inboxReadEvent,syncRead);
    return () => { alive.current = false; window.clearTimeout(initial); window.removeEventListener(inboxChangedEvent,sync); window.removeEventListener(inboxReadEvent,syncRead); };
  },[refresh]);

  function open() {
    setTab("inbox"); setStatus(""); setError(null);
    dialog.current?.showModal(); closeButton.current?.focus();
    void refresh();
  }
  function close() { dialog.current?.close(); trigger.current?.focus(); }
  async function read(id: string) {
    if (lock.current || !workspaceIsActive()) return;
    lock.current = true; setBusy(true); setError(null); setStatus("");
    try {
      const data = await apiRequest(notificationPath,isNotificationReadFor(id),{method:"PATCH",body:JSON.stringify({action:"read",id})});
      if (alive.current && workspaceIsActive()) {
        setInbox(old=>old ? applyInboxRead(old,data.notification) : old);
        setStatus(t("Đã đánh dấu đã đọc.","Marked as read."));
        window.dispatchEvent(new CustomEvent(inboxReadEvent,{detail:data.notification}));
      }
    } catch(err) { if(alive.current && workspaceIsActive()) setError(err); }
    finally { lock.current=false; if(alive.current) setBusy(false); }
  }
  async function change(input: {action:"preference";kind:SmartNotificationKind;enabled:boolean;consent:true} | {action:"artist";name:string;enabled:boolean;consent:true}) {
    if (lock.current || inbox?.mode !== "smart" || !workspaceIsActive()) return;
    lock.current=true; setBusy(true); setError(null); setStatus("");
    let unavailable=false;
    try {
      const data = await apiRequest(notificationPath,isNotificationSettings,{method:"PATCH",body:JSON.stringify(input)});
      const matches = input.action === "preference" ? data.preferences[input.kind].enabled === input.enabled :
        data.artistFollows.some(f=>artistKey(f.name)===artistKey(input.name)&&f.enabled===input.enabled) ||
          (!input.enabled && !data.artistFollows.some(f=>artistKey(f.name)===artistKey(input.name)));
      if(!matches) throw new ApiRequestError("INVALID_RESPONSE",200);
      if(alive.current && workspaceIsActive()) {
        setInbox(old=>old?.mode==="smart"?{...old,...data}:old);
        if(input.action==="artist"&&input.enabled) setArtist("");
        setStatus(t("Đã lưu lựa chọn.","Preference saved."));
      }
    } catch(err) {
      if (alive.current && workspaceIsActive()) {
        setError(err);
        if(err instanceof ApiRequestError && err.code==="SMART_NOTIFICATIONS_UNAVAILABLE"){
          unavailable=true;
          setInbox(null);
        }
      }
    } finally {lock.current=false; if(alive.current) setBusy(false);}
    if(unavailable) void refresh(true);
  }
  async function start() {
    if(lock.current || inbox?.mode !== "no_session" || !inbox.smartAvailable || !workspaceIsActive())return;
    lock.current=true;setBusy(true);setError(null);
    try {
      const data=await apiRequest(notificationPath,isNotificationInbox,{method:"POST",body:JSON.stringify({action:"start",consent:true})});
      if(data.mode!=="smart") throw new ApiRequestError("INVALID_RESPONSE",200);
      if(alive.current&&workspaceIsActive())setInbox(data);
    }catch(err){
      if(alive.current&&workspaceIsActive()){
        setError(err);
        // A flag can change between the passive read and an explicit start.
        // The server's unavailable response wins over a stale capability.
        if(err instanceof ApiRequestError && err.code==="SMART_NOTIFICATIONS_UNAVAILABLE")
          setInbox(old=>old?.mode==="no_session"?{...old,smartAvailable:false}:old);
      }
    }finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  const canShowSettings = !!inbox && (inbox.mode !== "no_session" || inbox.smartAvailable);
  const activeTab = canShowSettings ? tab : "inbox";
  const count = inbox?.unreadCount;
  const shown = inbox?.notifications.filter(n=>!unreadOnly||n.readAt===null)??[];
  const badge = count !== null && count !== undefined && count>0 ? (count>99?"99+":String(count)+(!inbox?.unreadCountExact?"+":"")) : null;
  const countLabel = count === null || count === undefined ? t("Chưa có số liệu chưa đọc","Unread count unavailable") :
    inbox?.unreadCountExact ? t(`${count} chưa đọc`,`${count} unread`) : t(`${count} chưa đọc trong danh sách`,`${count} unread in shown items`);
  return <>
    <button ref={trigger} className="icon-action notification-bell" type="button" onClick={open}
      aria-haspopup="dialog" aria-label={t("Thông báo", "Notifications")+", "+countLabel} title={t("Thông báo","Notifications")}>
      <Bell size={19} aria-hidden="true"/>{badge && <span className="notification-count" aria-hidden="true">{badge}</span>}
    </button>
    <dialog ref={dialog} className="notification-dialog" aria-labelledby="notification-center-title"
      onCancel={e=>{e.preventDefault();close();}}>
      <div className="notification-header">
        <div><h2 id="notification-center-title">{t("Thông báo","Notifications")}</h2>
          <p>{countLabel}</p></div>
        <button ref={closeButton} className="icon-action" type="button" onClick={close} aria-label={t("Đóng thông báo","Close notifications")}><X size={20} aria-hidden="true"/></button>
      </div>
      <div className="notification-controls">
        <button type="button" aria-pressed={activeTab==="inbox"} className="notification-tab" onClick={()=>setTab("inbox")}>{t("Hộp thư","Inbox")}</button>
        {canShowSettings&&<button type="button" aria-pressed={activeTab==="settings"} className="notification-tab" onClick={()=>setTab("settings")}><Settings2 size={16} aria-hidden="true"/>{t("Cài đặt","Settings")}</button>}
        <button type="button" className="icon-action refresh-inbox" onClick={()=>void refresh()} disabled={busy} aria-label={t("Làm mới thông báo","Refresh notifications")}><RefreshCw size={17} aria-hidden="true"/></button>
      </div>
      <div className="notification-body" aria-busy={busy}>
        {error!=null && <ErrorNotice error={error}/>}
        {status&&<p className="notification-feedback" role="status">{status}</p>}
        {busy&&!inbox&&<p role="status">{t("Đang tải…","Loading…")}</p>}
        {!busy&&!inbox&&!error&&<p>{t("Chưa tải được hộp thư. Hãy làm mới.","Inbox not loaded. Refresh to try again.")}</p>}
        {activeTab==="inbox" && inbox?.mode==="no_session" && <div className="notification-empty"><Bell size={29} aria-hidden="true"/><h3>{t("Chưa có phiên theo dõi","No active workspace")}</h3><p>{t("Theo dõi concert để quản lý thông báo trong ứng dụng.","Watch a concert to manage in-app notifications.")}</p><Link href="/concerts" className="button primary" onClick={close}>{t("Khám phá concert","Explore concerts")}</Link></div>}
        {activeTab==="inbox" && inbox && inbox.mode!=="no_session" && <>
          <div className="notification-filter"><label><input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)}/>{t("Chỉ chưa đọc","Unread only")}</label></div>
          {!shown.length?<div className="notification-empty"><Check size={26} aria-hidden="true"/><h3>{unreadOnly?t("Không có mục chưa đọc trong danh sách","No unread items shown"):t("Chưa có thông báo được lưu","No stored notifications")}</h3><p>{t("Thông báo chỉ xuất hiện khi dịch vụ có dữ liệu đã xác minh và bạn đã cho phép.","Notifications appear only after verified updates and your consent.")}</p><Link href="/watchlist" onClick={close}>{t("Xem danh sách theo dõi","View watchlist")}</Link></div>:
            <ul className="notification-list">{shown.map(n=><li key={n.id} className={n.readAt===null?"notice-row is-unread":"notice-row"}>
              <div className="notice-row-top"><span className="notice-kind">{kindLabel(n.kind)}</span><span className="notice-read-label">{n.readAt===null?t("Chưa đọc","Unread"):t("Đã đọc","Read")}</span></div>
              <h3>{n.eventId?<Link href={"/events/"+encodeURIComponent(n.eventId)} onClick={close}>{n.title}</Link>:n.title}</h3>
              {n.artistName&&<p>{n.artistName}</p>}
              <p className="notice-value">{n.oldValue&&<><span>{valueLabel(n.oldValue,locale)}</span><span aria-hidden="true"> → </span></>}{valueLabel(n.newValue,locale)}</p>
              <p className="notice-time">{t("Ghi nhận","Observed")}: {dateTime(n.observedAt,locale)}</p>
              <div className="notice-actions">
                {n.evidence.filter(e=>safeUrl(e.url)&&["official_organizer","authorized_seller"].includes(e.sourceType)).slice(0,2).map(e=><a key={e.id} href={safeUrl(e.url)!} target="_blank" rel="noreferrer">{t("Nguồn","Source")} <ArrowUpRight size={13} aria-hidden="true"/></a>)}
                {n.readAt===null&&<button type="button" className="text-button" disabled={busy} onClick={()=>void read(n.id)}>{t("Đánh dấu đã đọc","Mark as read")}</button>}
              </div>
            </li>)}</ul>}
          {!inbox.unreadCountExact&&<p className="notice-time">{t("Chỉ hiển thị tối đa 50 mục gần nhất.","Showing up to 50 recent items.")}</p>}
        </>}
        {activeTab==="settings"&&inbox?.mode==="no_session"&&inbox.smartAvailable&&<div className="notification-empty"><p>{t("Mở không gian riêng để chỉnh quyền nhận thông báo. Hành động này không tự bật bất kỳ loại thông báo nào.","Start a private workspace to manage preferences. No notification type is enabled automatically.")}</p><button type="button" className="button primary" disabled={busy} onClick={()=>void start()}>{t("Mở cài đặt thông báo","Start notification settings")}</button></div>}
        {activeTab==="settings"&&inbox?.mode==="legacy"&&<div className="notification-empty"><h3>{t("Cài đặt chi tiết chưa khả dụng","Detailed preferences unavailable")}</h3><p>{t("Bạn vẫn có thể bật hoặc tạm dừng các theo dõi hiện có. Chưa thể lưu quyền nhận từng loại thông báo mới.","You can still resume or pause existing watches. Per-type smart notification settings are not available yet.")}</p><Link href="/watchlist" className="button primary" onClick={close}>{t("Quản lý theo dõi","Manage watches")}</Link></div>}
        {activeTab==="settings"&&inbox?.mode==="smart"&&inbox.preferences&&inbox.artistFollows&&<>
          <p className="notification-setting-note">{t("Chỉ lưu trong ứng dụng khi có dữ liệu nguồn đã xác minh. Bật từng loại để đồng ý nhận thông báo từ các theo dõi phù hợp.","In-app only, when verified source data is available. Enable each type to consent to notices from matching follows.")}</p>
          <ul className="notification-settings-list">{SMART_NOTIFICATION_KINDS.map(kind=>{
            const enabled=inbox.preferences![kind].enabled;
            return <li key={kind}><button type="button" className="notification-setting" disabled={busy} aria-pressed={enabled} onClick={()=>void change({action:"preference",kind,enabled:!enabled,consent:true})}><span>{kindLabel(kind)}</span><span className={enabled?"setting-on":"setting-off"}>{enabled?t("Bật","On"):t("Tắt","Off")}</span></button></li>;
          })}</ul>
          <section className="notification-artist"><h3><Music2 size={19} aria-hidden="true"/> {t("Nghệ sĩ theo dõi","Followed artists")}</h3>
            <form onSubmit={e=>{e.preventDefault();if(artistKey(artist))void change({action:"artist",name:artist.trim(),enabled:true,consent:true});}}>
              <label htmlFor="notification-artist-name">{t("Tên nghệ sĩ chính xác","Exact artist name")}</label>
              <p className="notice-time">{t("Khớp đúng tên có dấu từ nguồn xác minh, không tìm gần đúng.","Matches the exact accented name in verified source evidence, not a fuzzy search.")}</p>
              <div className="notification-artist-input"><input id="notification-artist-name" value={artist} onChange={e=>setArtist(e.target.value)} maxLength={120} required disabled={busy}/><button className="button primary" disabled={busy||!artistKey(artist)}>{t("Theo dõi","Follow")}</button></div>
            </form>
            <ul className="notification-settings-list">{inbox.artistFollows.map(f=><li key={artistKey(f.name)}><button type="button" className="notification-setting" aria-pressed={f.enabled} disabled={busy} onClick={()=>void change({action:"artist",name:f.name,enabled:!f.enabled,consent:true})}><span>{f.name}</span><span>{f.enabled?t("Bỏ theo dõi","Unfollow"):t("Theo dõi lại","Follow again")}</span></button></li>)}</ul>
          </section>
        </>}
      </div>
      <div className="notification-footer">{t("Thông báo đã lưu không bảo đảm vé hiện còn. Kiểm tra nguồn trước khi mua.","Stored notices do not guarantee current inventory. Check the source before buying.")}</div>
    </dialog>
  </>;
}
