"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { googleAppPassword, mailService } from "@/lib/mail-text";
import { api, CopyButton, Drawer } from "../ui";
import { timeAgo } from "./types";

export type Integ = { kind: "slack" | "email" | "kakao"; label: string; hint: string; ready: boolean; notify_approvals: boolean; notify_done: boolean; last_error: string | null; last_sent_at: string | null };
type Ev = { id: string; title: string; starts_at: string; minutes: number; note: string; created_by: string };

export function useIntegrations() {
  const [list, setList] = useState<Integ[] | null>(null);
  const load = () => api<{ integrations: Integ[] }>("/api/integrations").then((r) => setList(r.integrations)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  return { list, load };
}

const ext = (href: string, label: string) => <a href={href} target="_blank" rel="noopener noreferrer">{label}<Icon name="external" size={12} /></a>;

/** 내 이메일 연결하기: 결재 카드·대화·더 보기에서 바로 연다 */
export function MailDrawer({ onClose, onDone, toast }: { onClose: () => void; onDone?: () => void; toast: (m: string) => void }) {
  const { list, load } = useIntegrations();
  const it = list?.find((x) => x.kind === "email");
  return (
    <Drawer title={tx("내 이메일 연결하기")} onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>{tx("팀이 쓴 메일을 내 주소로 보낼 수 있게 해요. 메일은")}{" "}<b>{tx("대표님이 결재한 것만")}</b>{tx(" 나가요. 받은 메일은 읽지 않아요.")}</p>
      {list === null ? <p className="muted">{tx("불러오는 중…")}</p>
        : it ? <Service kind="email" icon="mail" name={tx("메일")} desc={tx("결재가 난 메일을 실제로 보내기, 나에게 알림")} it={it} open={false} setOpen={() => {}} reload={load} toast={toast}>{null}</Service>
        : <div className="card stack conn"><MailForm done={() => { load(); onDone?.(); }} toast={toast} /></div>}
    </Drawer>
  );
}

/** 외부 앱 연동: 슬랙 · 메일 · 카카오톡 · 캘린더 (모두 '간단 연결' 방식) */
export function ConnectDrawer({ onClose, toast }: { onClose: () => void; toast: (m: string) => void }) {
  const { list, load } = useIntegrations();
  const [open, setOpen] = useState<string | null>(null);
  const get = (k: Integ["kind"]) => list?.find((x) => x.kind === k);
  return (
    <Drawer title={tx("외부 앱 연동")} onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>{tx("팀원이 인터넷에서 찾아보고, 결과물을 슬랙·메일·카카오톡으로 보내고, 팀 일정을 내 캘린더에서 볼 수 있어요. 바깥으로 보내는 일은 늘")}{" "}<b>{tx("대표님 결재 뒤에만")}</b>{tx(" 해요. 연결 정보는 잠가서 저장해요.")}</p>
      {list === null ? <p className="muted">{tx("불러오는 중…")}</p> : (
        <>
          <WebCard toast={toast} />
          <Service kind="slack" icon="chat" name={tx("슬랙")} desc={tx("채널에 결재 요청·결과물 보내기")} it={get("slack")} open={open === "slack"} setOpen={(o) => setOpen(o ? "slack" : null)} reload={load} toast={toast}>
            <SlackForm done={() => { load(); setOpen(null); }} toast={toast} />
          </Service>
          <Service kind="email" icon="mail" name={tx("메일 (지메일·네이버·아웃룩)")} desc={tx("결재가 난 메일을 실제로 보내기, 나에게 알림")} it={get("email")} open={open === "email"} setOpen={(o) => setOpen(o ? "email" : null)} reload={load} toast={toast}>
            <MailForm done={() => { load(); setOpen(null); }} toast={toast} />
          </Service>
          <Service kind="kakao" icon="send" name={tx("카카오톡 (나에게 보내기)")} desc={tx("결재할 일이 생기면 내 카톡으로 알림")} it={get("kakao")} open={open === "kakao"} setOpen={(o) => setOpen(o ? "kakao" : null)} reload={load} toast={toast}>
            <KakaoForm toast={toast} />
          </Service>
          <CalendarCard toast={toast} />
        </>
      )}
    </Drawer>
  );
}

function Service({ kind, icon, name, desc, it, open, setOpen, reload, toast, children }: {
  kind: Integ["kind"]; icon: string; name: string; desc: string; it?: Integ; open: boolean; setOpen: (o: boolean) => void; reload: () => void; toast: (m: string) => void; children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const patch = async (b: object, msg: string) => {
    setBusy(true);
    try { await api(`/api/integrations/${kind}`, "PATCH", b); toast(msg); } catch (e) { toast((e as Error).message); }
    reload(); setBusy(false);
  };
  return (
    <div className="card stack conn">
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <span className="fic"><Icon name={icon} /></span>
        <span style={{ flex: 1, display: "grid" }}><b>{name}</b><small className="muted">{desc}</small></span>
        {it ? <span className={`pill ${it.ready && !it.last_error ? "ok" : "warn"}`}>{it.ready ? (it.last_error ? tx("확인 필요") : tx("연결됨")) : tx("로그인 남음")}</span>
          : <button className="btn small" onClick={() => setOpen(!open)}>{open ? tx("닫기") : tx("연결하기")}</button>}
      </div>
      {it && (
        <>
          <small className="muted">{it.label} · {it.hint}{it.last_sent_at ? ` · ${tx("마지막으로 보냄 {0}", [timeAgo(it.last_sent_at)])}` : ""}</small>
          {it.last_error && <p className="error" style={{ margin: 0 }}>{tx(it.last_error)}</p>}
          <div className="chips">
            <button className={`chip ${it.notify_approvals ? "on" : ""}`} disabled={busy} onClick={() => patch({ notify_approvals: !it.notify_approvals }, it.notify_approvals ? tx("결재 알림을 껐어요") : tx("결재할 일이 생기면 알려 드릴게요"))}>{tx("결재 요청 알림")}</button>
            <button className={`chip ${it.notify_done ? "on" : ""}`} disabled={busy} onClick={() => patch({ notify_done: !it.notify_done }, it.notify_done ? tx("완료 알림을 껐어요") : tx("일을 완료하면 알려 드릴게요"))}>{tx("완료 알림")}</button>
          </div>
          <div className="row">
            <button className="btn ghost small" disabled={busy || !it.ready} onClick={() => patch({ test: true }, tx("시험 알림을 보냈어요. 도착했는지 확인해 보세요."))}>{tx("시험 알림 보내기")}</button>
            {kind === "kakao" && !it.ready && <button className="btn ghost small" onClick={() => setOpen(!open)}>{tx("다시 연결하기")}</button>}
            <span className="spacer" />
            <button className="btn plain small" disabled={busy} onClick={async () => { setBusy(true); try { await api(`/api/integrations/${kind}`, "DELETE"); toast(tx("연결을 끊었어요")); } catch (e) { toast((e as Error).message); } reload(); setBusy(false); }}>{tx("연결 끊기")}</button>
          </div>
          {kind === "kakao" && !it.ready && open && children}
        </>
      )}
      {!it && open && children}
    </div>
  );
}

function SlackForm({ done, toast }: { done: () => void; toast: (m: string) => void }) {
  const [url, setUrl] = useState(""), [ch, setCh] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try { await api("/api/integrations", "POST", { kind: "slack", url: url.trim(), channel: ch.trim() || undefined }); toast(tx("슬랙에 연결했어요. 채널에 확인 메시지를 보냈어요.")); done(); }
      catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
    }}>
      <ol className="howto">
        <li>{ext("https://api.slack.com/apps?new_app=1", tx("슬랙 앱 만들기"))} {tx("에서 'From scratch'로 앱을 만들어요.")}</li>
        <li>{tx("왼쪽 'Incoming Webhooks'를 켜고 'Add New Webhook'으로 보낼 채널을 골라요.")}</li>
        <li>{tx("https://hooks.slack.com/ 으로 시작하는 주소를 복사해 아래에 붙여 넣어요.")}</li>
      </ol>
      <label className="field">{tx("웹후크 주소")}<input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.slack.com/services/…" autoComplete="off" spellCheck={false} /></label>
      <label className="field">{tx("채널 이름")} <small>{tx("선택 · 화면에 보일 이름")}</small><input className="input" value={ch} maxLength={80} onChange={(e) => setCh(e.target.value)} placeholder="#general" /></label>
      {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn yellow" disabled={busy || !url.trim()}>{busy ? tx("확인 메시지 보내는 중…") : tx("연결하기")}</button>
    </form>
  );
}

const PRESETS = [["gmail", "Gmail"], ["naver", "Naver"], ["outlook", "Outlook"], ["custom", ""]] as const;
function MailForm({ done, toast }: { done: () => void; toast: (m: string) => void }) {
  const [p, setP] = useState<(typeof PRESETS)[number][0]>("gmail");
  const [f, setF] = useState({ user: "", pass: "", host: "", port: "465", from_name: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      if (p === "gmail" && !googleAppPassword(f.pass)) { setErr(tx("구글 앱 비밀번호는 영문 16자리예요. 평소 쓰는 구글 비밀번호는 넣지 말고, 위의 [앱 비밀번호 만들기]에서 새로 만들어 넣어 주세요.")); return; }
      setBusy(true);
      try {
        await api("/api/integrations", "POST", { kind: "email", preset: p, user: f.user.trim(), pass: f.pass, from_name: f.from_name.trim() || undefined,
          ...(p === "custom" ? { host: f.host.trim(), port: Number(f.port) || 465 } : {}) });
        toast(tx("메일을 연결했어요. {0}(으)로 확인 메일을 보냈어요.", [f.user.trim()])); done();
      } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
    }}>
      <div className="chips">{PRESETS.map(([k, n]) => <button type="button" key={k} className={`chip ${p === k ? "on" : ""}`} onClick={() => setP(k)}>{n || tx("직접 입력")}</button>)}</div>
      <ol className="howto">
        {p === "gmail" && <><li>{ext("https://myaccount.google.com/signinoptions/twosv", tx("2단계 인증 켜기"))} {tx("이미 켜져 있으면 넘어가요.")}</li><li>{ext("https://myaccount.google.com/apppasswords", tx("앱 비밀번호 만들기"))} {tx("에서 16자리 비밀번호를 만들어 아래에 넣어요.")}</li></>}
        {p === "naver" && <><li>{tx("네이버 메일 › 환경설정 › POP3/IMAP 설정에서 'IMAP/SMTP 사용'을 켜요.")}</li><li>{tx("2단계 인증을 쓰면 '애플리케이션 비밀번호'를 만들어 넣어요.")}</li></>}
        {p === "outlook" && <><li>{tx("마이크로소프트가 새 아웃룩 계정의 SMTP를 막아 둔 경우가 많아요. 안 되면 지메일이나 네이버를 써 주세요.")}</li><li>{tx("회사 계정이면 관리자가 'SMTP 인증'을 켜 줘야 해요.")}</li></>}
        {p === "custom" && <li>{tx("메일 업체가 알려 준 SMTP 서버 주소와 포트를 넣어요. (보통 465 또는 587)")}</li>}
        <li>{tx("일반 로그인 비밀번호는 넣지 마세요. 앱 전용 비밀번호만 써요.")}</li>
      </ol>
      <label className="field">{tx("보내는 메일 주소")}<input className="input" type="email" value={f.user} onChange={(e) => { setF({ ...f, user: e.target.value }); const s = mailService(e.target.value); if (s) setP(s); }} placeholder="me@gmail.com" autoComplete="off" /></label>
      <label className="field">{tx("앱 비밀번호")}<input className="input" type="password" value={f.pass} onChange={(e) => setF({ ...f, pass: e.target.value })} autoComplete="new-password" /></label>
      {p === "custom" && (
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <label className="field" style={{ flex: 3 }}>{tx("SMTP 서버")}<input className="input" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="smtp.example.com" /></label>
          <label className="field" style={{ flex: 1 }}>{tx("포트")}<input className="input" inputMode="numeric" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value.replace(/\D/g, "") })} /></label>
        </div>
      )}
      <label className="field">{tx("보내는 사람 이름")} <small>{tx("선택")}</small><input className="input" value={f.from_name} maxLength={60} onChange={(e) => setF({ ...f, from_name: e.target.value })} placeholder={tx("예: 오케스트라 팀")} /></label>
      {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn yellow" disabled={busy || !f.user.trim() || f.pass.length < 4 || (p === "custom" && !f.host.trim())}>{busy ? tx("확인 메일 보내는 중…") : tx("연결하기")}</button>
    </form>
  );
}

function KakaoForm({ toast }: { toast: (m: string) => void }) {
  const [key, setKey] = useState(""), [secret, setSecret] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const redirect = typeof location !== "undefined" ? `${location.origin}/api/integrations/kakao/callback` : "";
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      try {
        const r = await api<{ next?: string }>("/api/integrations", "POST", { kind: "kakao", rest_key: key.trim(), client_secret: secret.trim() || undefined });
        if (r.next) { toast(tx("카카오 로그인으로 이동해요")); location.href = r.next; }
      } catch (e2) { setErr((e2 as Error).message); setBusy(false); }
    }}>
      <ol className="howto">
        <li>{ext("https://developers.kakao.com/console/app", tx("카카오 개발자 콘솔"))} {tx("에서 앱을 하나 만들어요. (내 카톡으로만 보내서 심사가 필요 없어요)")}</li>
        <li>{tx("'카카오 로그인'을 켜고, Redirect URI에 아래 주소를 그대로 넣어요.")}
          <div className="row" style={{ flexWrap: "nowrap", marginTop: 6 }}>
            <code className="codeline">{redirect}</code>
            <CopyButton text={redirect} />
          </div>
        </li>
        <li>{tx("'동의항목'에서 '카카오톡 메시지 전송'을 '선택 동의'로 켜요.")}</li>
        <li>{tx("'앱 키'의 REST API 키를 아래에 넣어요. (클라이언트 시크릿을 켰다면 그것도)")}</li>
      </ol>
      <label className="field">{tx("REST API 키")}<input className="input" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} /></label>
      <label className="field">{tx("클라이언트 시크릿")} <small>{tx("켜 둔 경우만")}</small><input className="input" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" /></label>
      {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
      <button className="btn yellow" disabled={busy || key.trim().length < 10}>{tx("카카오 로그인으로 연결")}</button>
    </form>
  );
}

function CalendarCard({ toast }: { toast: (m: string) => void }) {
  const [d, setD] = useState<{ events: Ev[]; subscribed: boolean } | null>(null);
  const [url, setUrl] = useState(""), [adding, setAdding] = useState(false);
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const [f, setF] = useState({ title: "", date: today, time: "10:00", allDay: false });
  const load = () => api<{ events: Ev[]; subscribed: boolean }>("/api/calendar").then(setD).catch(() => setD({ events: [], subscribed: false }));
  useEffect(() => { load(); }, []);
  const fmt = (e: Ev) => {
    const t = new Date(e.starts_at);
    return e.minutes === 0 ? tx("{0} 하루 종일", [t.toISOString().slice(0, 10)]) : t.toLocaleString(undefined, { month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
  };
  return (
    <div className="card stack conn">
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <span className="fic"><Icon name="calendar" /></span>
        <span style={{ flex: 1, display: "grid" }}><b>{tx("캘린더 (구글·아웃룩·아이폰)")}</b><small className="muted">{tx("팀 일정과 작업 기한, 반복 업무를 내 캘린더에서 보기")}</small></span>
        {d?.subscribed && <span className="pill ok">{tx("구독 주소 있음")}</span>}
      </div>
      {url ? (
        <div className="stack" style={{ gap: 6 }}>
          <small><b>{tx("구독 주소 (지금 한 번만 보여요)")}</b></small>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <code className="codeline">{url}</code>
            <CopyButton text={url} />
          </div>
          <ol className="howto">
            <li>{tx("구글 캘린더: 왼쪽 '다른 캘린더' 옆 + › 'URL로 추가'에 붙여 넣기")}</li>
            <li>{tx("아이폰: 설정 › 캘린더 › 계정 › 계정 추가 › 기타 › '구독 캘린더 추가'")}</li>
            <li>{tx("아웃룩: 캘린더 추가 › '웹에서 구독'")}</li>
          </ol>
          <small className="muted">{tx("주소를 아는 사람은 일정을 볼 수 있어요. 새로 만들면 예전 주소는 막혀요. 캘린더 앱은 몇 시간마다 새로 읽어 와요.")}</small>
        </div>
      ) : (
        <div className="row">
          <button className="btn small" onClick={async () => { try { const r = await api<{ url: string }>("/api/calendar", "POST", { action: "token" }); setUrl(r.url); load(); } catch (e) { toast((e as Error).message); } }}>
            <Icon name="link" size={14} />{d?.subscribed ? tx("구독 주소 새로 만들기") : tx("구독 주소 만들기")}</button>
          {d?.subscribed && <button className="btn plain small" onClick={async () => { await api("/api/calendar", "POST", { action: "revoke" }).catch(() => {}); toast(tx("구독 주소를 막았어요")); load(); }}>{tx("구독 막기")}</button>}
        </div>
      )}
      <small className="muted">{tx("팀장에게 \"12월 24일 오후 3시 투자자 미팅 일정 잡아줘\"처럼 말해도 일정이 들어가요.")}</small>
      {(d?.events ?? []).map((e) => (
        <div key={e.id} className="row evline" style={{ flexWrap: "nowrap" }}>
          <Icon name="calendar" size={15} />
          <span style={{ flex: 1, minWidth: 0 }}><b>{e.title}</b> <small className="muted">{fmt(e)}</small></span>
          <button className="btn plain small" aria-label={tx("지우기")} onClick={async () => { await api(`/api/calendar/${e.id}`, "DELETE").catch(() => {}); load(); }}><Icon name="trash" size={14} /></button>
        </div>
      ))}
      {adding ? (
        <form className="stack" onSubmit={async (e) => {
          e.preventDefault();
          const starts = f.allDay ? `${f.date}T00:00:00Z` : `${f.date}T${f.time}:00+09:00`;
          try { await api("/api/calendar", "POST", { action: "add", title: f.title.trim(), starts_at: starts, minutes: f.allDay ? 0 : 60 }); toast(tx("일정을 넣었어요")); setF({ ...f, title: "" }); setAdding(false); load(); }
          catch (e2) { toast((e2 as Error).message); }
        }}>
          <input className="input" value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tx("예: 투자자 미팅")} />
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-label={tx("날짜")} />
            {!f.allDay && <input className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} aria-label={tx("시간")} style={{ width: 130 }} />}
          </div>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} />{tx("하루 종일")}</label>
          <small className="muted">{tx("시간은 서울 시간 기준이에요.")}</small>
          <div className="row"><button className="btn yellow small" disabled={!f.title.trim() || !f.date}>{tx("넣기")}</button><button type="button" className="btn plain small" onClick={() => setAdding(false)}>{tx("취소")}</button></div>
        </form>
      ) : <button className="btn ghost small" style={{ justifySelf: "start" }} onClick={() => setAdding(true)}><Icon name="plus" size={14} />{tx("일정 직접 넣기")}</button>}
    </div>
  );
}

type WebInfo = { enabled: boolean; provider: "auto" | "tavily" | "brave"; hint: string | null; engine: "tavily" | "brave" | "searxng" | "wikipedia" | null; builtin: boolean; used: number; per_day: number };
const ENGINE_NAME: Record<string, string> = { tavily: "Tavily", brave: "Brave Search", searxng: "SearXNG" };

/** 웹 검색: 팀원이 일하기 전에 인터넷에서 찾아보고 사이트를 직접 읽는다 */
function WebCard({ toast }: { toast: (m: string) => void }) {
  const [w, setW] = useState<WebInfo | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [q, setQ] = useState(""), [hits, setHits] = useState<{ title: string; url: string; snippet: string }[] | null>(null);
  const [more, setMore] = useState(false), [prov, setProv] = useState<"tavily" | "brave">("tavily"), [key, setKey] = useState("");
  const load = () => api<WebInfo>("/api/web").then(setW).catch(() => setW(null));
  useEffect(() => { load(); }, []);
  if (!w) return null;
  const put = async (b: object, msg: string) => {
    setBusy(true); setErr("");
    try { await api("/api/web", "PUT", b); toast(msg); setKey(""); setMore(false); } catch (e) { setErr((e as Error).message); }
    load(); setBusy(false);
  };
  const on = w.enabled && !!w.engine;
  return (
    <div className="card stack conn">
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <span className="fic"><Icon name="search" /></span>
        <span style={{ flex: 1, display: "grid" }}><b>{tx("웹 검색")}</b><small className="muted">{tx("팀원이 일하기 전에 인터넷에서 찾아보고 사이트를 직접 읽어요")}</small></span>
        <span className={`pill ${on ? "ok" : "warn"}`}>{on ? tx("켜짐") : w.engine ? tx("꺼짐") : tx("검색기 없음")}</span>
      </div>
      <small className="muted">
        {w.engine ? tx("검색기: {0}", [w.engine === "searxng" ? tx("함께 설치된 무료 검색기 (SearXNG)") : w.engine === "wikipedia" ? tx("위키백과 (가입 없이 되는 기본 검색). 무료 Tavily 키를 넣으면 인터넷 전체에서 찾아요") : `${ENGINE_NAME[w.engine]} ${w.hint ?? ""}`]) : tx("이 서버에는 기본 검색기가 없어요. 아래에서 무료 검색 키를 넣으면 쓸 수 있어요.")}
        {" · "}{tx("오늘 {0} / {1}번", [w.used, w.per_day])}
      </small>
      <small className="muted">{tx("\"요즘 전기차 보조금 조사해 줘\"처럼 찾아볼 일이나 사이트 주소를 주면, 찾아본 자료의 출처를 결과물 끝에 달아요.")}</small>
      <div className="row">
        {w.engine && <button className="btn small" disabled={busy} onClick={() => put({ enabled: !w.enabled }, w.enabled ? tx("웹 검색을 껐어요") : tx("웹 검색을 켰어요"))}>{w.enabled ? tx("끄기") : tx("켜기")}</button>}
        <button className="btn ghost small" onClick={() => setMore(!more)}>{more ? tx("닫기") : w.provider !== "auto" ? tx("검색 키 바꾸기") : tx("더 안정적인 검색 (선택)")}</button>
        {w.provider !== "auto" && w.builtin && <button className="btn plain small" disabled={busy} onClick={() => put({ provider: "auto" }, tx("기본 검색기로 돌아갔어요"))}>{tx("기본 검색기로")}</button>}
      </div>
      {on && (
        <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setErr(""); setHits(null);
          try { setHits((await api<{ hits: { title: string; url: string; snippet: string }[] }>("/api/web", "POST", { q: q.trim() })).hits); } catch (e2) { setErr((e2 as Error).message); }
          load(); setBusy(false);
        }}>
          <input className="input" value={q} maxLength={120} onChange={(e) => setQ(e.target.value)} placeholder={tx("시험 검색 (예: 오늘 서울 날씨)")} />
          <button className="btn ghost small" style={{ flexShrink: 0 }} disabled={busy || q.trim().length < 2}><Icon name="search" size={14} />{tx("검색")}</button>
        </form>
      )}
      {hits && (hits.length ? hits.slice(0, 3).map((h) => (
        <a key={h.url} className="evline" href={h.url} target="_blank" rel="noopener noreferrer" style={{ display: "grid", textDecoration: "none", color: "inherit" }}>
          <b>{h.title || h.url}</b><small className="muted">{h.snippet.slice(0, 140)}</small>
        </a>
      )) : <small className="muted">{tx("검색 결과가 없어요")}</small>)}
      {more && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); put({ provider: prov, key: key.trim(), enabled: true }, tx("검색 키를 확인하고 저장했어요")); }}>
          <div className="chips">
            <button type="button" className={`chip ${prov === "tavily" ? "on" : ""}`} onClick={() => setProv("tavily")}>Tavily</button>
            <button type="button" className={`chip ${prov === "brave" ? "on" : ""}`} onClick={() => setProv("brave")}>Brave Search</button>
          </div>
          <ol className="howto">
            {prov === "tavily" ? <>
              <li>{ext("https://app.tavily.com", tx("Tavily 가입하기"))} {tx("(무료: 한 달 1,000번, 카드 필요 없음)")}</li>
              <li>{tx("첫 화면의 API Key(tvly-로 시작)를 복사해 아래에 붙여 넣어요.")}</li>
            </> : <>
              <li>{ext("https://api-dashboard.search.brave.com", tx("Brave Search API 가입하기"))} {tx("(무료 크레딧이 매달 있어요, 카드 등록 필요)")}</li>
              <li>{tx("API Keys 메뉴에서 키를 만들어 복사해 아래에 붙여 넣어요.")}</li>
            </>}
          </ol>
          <label className="field">{tx("검색 키")}<input className="input" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} type="password" /></label>
          <small className="muted">{tx("키는 잠가서 저장하고, 화면에는 끝 4자리만 보여요.")}</small>
          <button className="btn yellow" disabled={busy || key.trim().length < 8}>{busy ? tx("확인하는 중…") : tx("확인하고 저장")}</button>
        </form>
      )}
      {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
