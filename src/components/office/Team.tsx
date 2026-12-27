"use client";
import { KINDS } from "@/lib/org/kinds";
import { WORDS, type Kind } from "@/lib/org/types";
import { trDeep, tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { useEffect, useState } from "react";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { api, Drawer, Modal, Tip } from "../ui";
import { DocViewer } from "./Drawers";
import { TierPicker } from "../Tier";
import { MinutesPick } from "../RulesEditor";
import { MIN_TASK_MINUTES, minutesText } from "@/lib/minutes";
import { LookEditor } from "./LookEditor";
import { TemplateTab } from "./TemplateTab";
import { Terminal } from "./Terminal";
import { isCodeField } from "@/lib/sandbox";
import { ACTIVITY_LABEL, TIER_NAME, stepState, timeAgo, type OfficeState, type StateBot } from "./types";

const statusOf = (b: StateBot) => ACTIVITY_LABEL[b.activity] ?? ACTIVITY_LABEL.idle;
const LEAD_WORD = (st: OfficeState) => WORDS[st.tenant.kind].lead;

/** 지금 이 팀원이 하고 있는 일 한 줄 */
function nowDoing(st: OfficeState, b: StateBot): string {
  const t = st.tasks.find((x) => x.owner_id === b.id && ["in_progress", "in_review", "awaiting_approval"].includes(x.status));
  if (t) return `${t.title} · ${stepState(t).label}`;
  const r = st.tasks.find((x) => x.status === "in_review" && x.reviewer === b.name);
  if (r) return tx("{0}의 \"{1}\" 검수 중", [r.owner, r.title]);
  if (b.activity === "meeting") return tx("회의 중");
  return ""; // 쉬는 팀원은 이름과 분야만 (하는 일은 눌러서 본다)
}

/** 조직도: 대표 → 팀장 → 팀원 (넓은 화면에서는 대화 옆, 휴대폰은 '팀' 창) */
export function TeamList({ st, onMember, compact }: { st: OfficeState; onMember: (id: string) => void; compact?: boolean }) {
  const lead = st.bots.find((b) => b.role === "lead" && b.status === "active");
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  return (
    <div className={`orgtree ${compact ? "compact" : ""}`}>
      {lead && (
        <button className="orow lead" onClick={() => onMember(lead.id)}>
          <span className="oface"><Avatar n={lead.avatar} /><i className={`dot ${lead.activity}`} /></span>
          <span className="otext"><b>{lead.name}<small>{LEAD_WORD(st)}</small></b></span>
        </button>
      )}
      <div className="obranch">
        {team.map((b) => {
          const s = statusOf(b);
          return (
            <button key={b.id} className="orow" onClick={() => onMember(b.id)}>
              <span className="oface"><Avatar n={b.avatar} /><i className={`dot ${b.activity}`} /></span>
              <span className="otext">
                <b>{b.name}<small>{b.field ?? b.title}{b.employment === "contract" ? tx(" · 계약") : ""}</small></b>
                {nowDoing(st, b) && <small className="muted ellip">{nowDoing(st, b)}</small>}
              </span>
              {!compact && <span className={`pill ${s.cls}`}>{s.t}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Detail = {
  bot: { id: string; name: string; title: string; mission: string; model_tier: string; role: string; field: string | null; avatar: number; activity: string;
    employment: string; contract_project: string | null; contract_until: string | null; soul_md: string; soul_extra?: string; task_minutes: number | null; team_minutes: number | null;
    doc_template?: string | null; template_file_id?: string | null; template_file_name?: string | null };
  sessions: { id: string; label: string; purpose: string; status: string; model: string; tokens_used: number; token_budget: number; created_at: string;
    events: { type: string; content: string; at: string }[] }[];
  deliverables: { id: string; title: string; version: number; created_at: string; task_status: string }[];
  stats: { done: number; open: number };
};

/** 팀원(또는 팀장) 한 명 보기: 하는 일 · 결과물 · 프로필 고치기 · 내보내기 */
export function MemberSheet({ id, st, onClose, toast, onChat, onCall }: { id: string; st: OfficeState; onClose: () => void; toast: (m: string) => void; onChat: () => void; onCall: () => void }) {
  const [tab, setTab] = useState<"work" | "out" | "term" | "form" | "soul" | "profile">("work");
  const [rev, setRev] = useState(0);
  const [d, setD] = useState<Detail | null>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const live = st.bots.find((b) => b.id === id);
  useEffect(() => {
    let on = true;
    const load = () => api<Detail>(`/api/bots/${id}`).then((x) => on && setD(x)).catch(() => {});
    load(); const t = setInterval(load, 2500);
    return () => { on = false; clearInterval(t); };
  }, [id]);
  if (!d) return <Drawer title={tx("불러오는 중…")} onClose={onClose}><p className="muted">{tx("잠깐만요…")}</p></Drawer>;
  const isLead = d.bot.role === "lead";
  const s = live ? statusOf(live) : ACTIVITY_LABEL.idle;
  return (
    <Drawer onClose={onClose} tip={isLead ? undefined : tx("{0}에게 직접 말하지 않아도 돼요. 팀장에게 말하면 알맞은 일을 {1}에게 맡겨요.", [d.bot.name, d.bot.name])} title={
      <span className="row" style={{ flexWrap: "nowrap", gap: 12 }}>
        <span style={{ width: 44, flex: "none" }}><Avatar n={d.bot.avatar} /></span>
        <span style={{ display: "grid", gap: 2 }}>
          <span>{d.bot.name} <small className="muted" style={{ fontSize: 14, fontWeight: 500 }}>{isLead ? LEAD_WORD(st) : tx("{0} 팀원", [d.bot.field ? tx(d.bot.field) : ""])}</small></span>
          <span><span className={`pill ${s.cls}`}>{s.t}</span> <small className="muted" style={{ fontSize: 13, fontWeight: 500 }}>{tx("완료 {0} · 작업 중 {1}", [d.stats.done, d.stats.open])}</small></span>
        </span>
      </span>}>
      {d.bot.role !== "hr" && <div className="row">
        {isLead && <button className="btn yellow" onClick={onChat}><Icon name="chat" size={17} />{tx("{0}에게 일 맡기기", [d.bot.name])}</button>}
        <button className="btn ghost" onClick={onCall}><Icon name="video" size={17} />{tx("화상통화")}</button>
      </div>}
      <div className="seg" role="tablist">
        {([["work", isLead ? tx("나눠 준 일") : tx("하는 일")], ["out", tx("결과물")], ...(isCodeField(d.bot.field) && !isLead ? [["term", tx("터미널")] as const] : []), ...(isLead ? [] : [["form", tx("양식")] as const]), ["soul", tx("설명서")], ["profile", tx("프로필")]] as const).map(([k, t]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      {tab === "work" && (
        isLead ? <LeadWork st={st} /> : (
          <div className="stack">
            {d.sessions.length === 0 && <div className="card muted">{tx("아직 맡은 일이 없어요.")}</div>}
            {d.sessions.map((x) => (
              <div className="sess" key={x.id}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span className={`pill ${x.status === "running" ? "acc" : x.status === "completed" ? "ok" : ""}`}>
                    {x.status === "running" ? (x.purpose === "review" ? tx("작업 중 · 검수") : tx("작업 중")) : x.status === "completed" ? (x.purpose === "review" ? tx("검수 완료") : tx("완료")) : tx("멈춤")}
                  </span>
                  <small className="muted">{timeAgo(x.created_at)}</small>
                </div>
                <b style={{ fontSize: 15 }}>{x.label.replace(/^\[|\]$/g, "").split(" - ").slice(-1)[0]}</b>
                <div className="bar" title={tx("토큰 {0} / {1}", [x.tokens_used, x.token_budget])}><i style={{ width: `${Math.min(100, (x.tokens_used / Math.max(1, x.token_budget)) * 100)}%` }} /></div>
                <details>
                  <summary>{tx("진행 기록 {0}개 · {1}", [x.events.length, x.model])}</summary>
                  <div className="timeline">{x.events.map((e, i) => <div key={i}>{e.content}</div>)}</div>
                </details>
              </div>
            ))}
          </div>
        )
      )}
      {tab === "out" && (
        <div className="stack">
          {d.deliverables.length === 0 && <div className="card muted">{tx("아직 결과물이 없어요.")}</div>}
          {d.deliverables.map((x) => (
            <button key={x.id} className="list-btn" onClick={() => setDoc(x.id)}>
              <span style={{ display: "grid" }}><b>{x.title}</b><small className="muted">v{x.version} · {timeAgo(x.created_at)}</small></span>
              <span className={`pill ${x.task_status === "done" ? "ok" : ""}`}>{x.task_status === "done" ? tx("완료") : x.task_status === "awaiting_approval" ? tx("결재 대기") : tx("진행 중")}</span>
            </button>
          ))}
        </div>
      )}
      {tab === "term" && <Terminal botId={d.bot.id} />}
      {tab === "form" && <TemplateTab key={rev} bot={d.bot} toast={toast} onSaved={() => api<Detail>(`/api/bots/${id}`).then((x) => { setD(x); setRev((r) => r + 1); }).catch(() => {})} />}
      {tab === "soul" && <Soul d={d} toast={toast} />}
      {tab === "profile" && <Profile d={d} toast={toast} onGone={onClose} members={st.bots.filter((b) => b.role === "member" && b.status === "active").length} />}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </Drawer>
  );
}

/** SOUL.md: 이 팀원이 일할 때 늘 읽는 설명서. 규칙 부분은 자동, 끝에 대표가 지시를 덧붙일 수 있다. */
function Soul({ d, toast }: { d: Detail; toast: (m: string) => void }) {
  const [extra, setExtra] = useState(d.bot.soul_extra ?? "");
  const [busy, setBusy] = useState(false);
  const changed = extra.trim() !== (d.bot.soul_extra ?? "").trim();
  const save = async () => {
    setBusy(true);
    try { await api(`/api/bots/${d.bot.id}`, "PATCH", { soul_extra: extra }); toast(tx("설명서에 덧붙였어요. 다음 일부터 따라요.")); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const download = () => {
    const name = `SOUL-${d.bot.name}.md`;
    const save = (globalThis as { __orchSave?: (f: string, x: string) => unknown }).__orchSave;
    if (save) return save(name, d.bot.soul_md);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([d.bot.soul_md], { type: "text/markdown" })); a.download = name; a.click();
  };
  return (
    <div className="stack">
      <div className="card stack">
        <b className="fl">{tx("덧붙일 지시")}<Tip>{tx("말투, 꼭 지킬 것, 하지 말 것을 적어 주세요. 공통 규칙(검수·결재·반복 제한)은 바꿀 수 없어요.")}</Tip></b>
        <textarea className="input" rows={4} maxLength={1500} value={extra} onChange={(e) => setExtra(e.target.value)}
          placeholder={d.bot.role === "lead" ? tx("예: 보고는 항상 세 줄 요약으로 해 주세요") : tx("예: 코드는 주석을 한국어로 달아 주세요")} />
        <div className="row"><button className="btn" disabled={busy || !changed} onClick={save}>{tx("저장")}</button><span className="spacer" />
          <small className="muted">{extra.length}/1500</small></div>
      </div>
      <div className="card stack">
        <div className="row"><b>{tx("SOUL.md 전체")}</b><span className="spacer" /><button className="btn ghost tiny" onClick={download}><Icon name="download" size={14} />{tx("내려받기")}</button></div>
        <pre className="soul">{d.bot.soul_md}</pre>
      </div>
    </div>
  );
}

function LeadWork({ st }: { st: OfficeState }) {
  const open = st.tasks.filter((t) => !["done", "failed", "cancelled"].includes(t.status));
  return (
    <div className="stack">
      {open.length === 0 && <div className="card muted">{tx("지금 나눠 준 일이 없어요.")}</div>}
      {open.map((t) => { const s = stepState(t); return (
        <div key={t.id} className="wrow">
          <span className="wtext"><b>{t.title}</b><small className="muted">{t.owner}{t.owner_field ? ` (${t.owner_field})` : ""} · {t.project}</small></span>
          <span className={`pill ${s.cls}`}>{s.label}</span>
        </div>
      ); })}
    </div>
  );
}

const FIELDS = trDeep(["개발", "디자인", "마케팅", "리서치", "검수", "고객지원", "데이터", "번역"]);
const UNI_FIELDS = trDeep(["강의", "실습", "상담", "행정", "채점", "연구"]);

function Profile({ d, toast, onGone, members }: { d: Detail; toast: (m: string) => void; onGone: () => void; members: number }) {
  const [f, setF] = useState({ name: d.bot.name, field: d.bot.field ?? "", mission: d.bot.mission ?? "", model_tier: d.bot.model_tier, task_minutes: d.bot.task_minutes ?? null });
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const isLead = d.bot.role === "lead";
  const changed = f.name !== d.bot.name || f.field !== (d.bot.field ?? "") || f.mission !== (d.bot.mission ?? "") || f.model_tier !== d.bot.model_tier || f.task_minutes !== (d.bot.task_minutes ?? null);
  async function save() {
    setBusy(true);
    try {
      await api(`/api/bots/${d.bot.id}`, "PATCH", { name: f.name.trim(), ...(isLead ? {} : { field: f.field.trim(), task_minutes: f.task_minutes }), mission: f.mission.trim() || undefined, model_tier: f.model_tier });
      toast(tx("저장했어요. 팀 설명서도 새로 만들었어요."));
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      {d.bot.employment === "contract" && <div className="notice">{tx("계약 팀원 · {0}까지", [d.bot.contract_until?.slice(0, 10)])}</div>}
      <LookEditor botId={d.bot.id} avatar={d.bot.avatar} toast={toast} onSaved={(n) => { d.bot.avatar = n; }} />
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">{tx("이름")}<input className="input" value={f.name} maxLength={20} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        {!isLead && (
          <label className="field">{tx("분야")}<input className="input" value={f.field} maxLength={20} onChange={(e) => setF({ ...f, field: e.target.value })} />
            <span className="chips">{[...FIELDS, ...UNI_FIELDS].slice(0, 8).map((x) => <button type="button" key={x} className={`chip small ${f.field === x ? "on" : ""}`} onClick={() => setF({ ...f, field: x })}>{x}</button>)}</span>
          </label>
        )}
        <label className="field">{isLead ? tx("팀 목표") : tx("하는 일")}<textarea className="textarea" rows={2} value={f.mission} maxLength={200} onChange={(e) => setF({ ...f, mission: e.target.value })} /></label>
        <div className="field"><span className="fl">{tx("AI 종류")}<Tip>{tx("무거울수록 똑똑하지만 무료 한도를 빨리 써요")}</Tip></span>
          <TierPicker value={f.model_tier} field={f.field} role={f.mission} onChange={(t) => setF({ ...f, model_tier: t })} />
        </div>
        {!isLead && (
          <div className="field"><span className="fl">{tx("작업 하나의 최대 시간")}<Tip>{tx("이 팀원만 다르게 정해요. 영상처럼 오래 걸리는 일을 맡는 팀원은 넉넉하게 잡아 주세요.")}</Tip></span>
            <MinutesPick value={f.task_minutes} options={[60, 240, 480]} extra={[[null, tx("팀 설정대로 ({0})", [d.bot.team_minutes ? minutesText(d.bot.team_minutes) : tx("제한 없음")])], [0, tx("제한 없음")]]} min={MIN_TASK_MINUTES} onChange={(task_minutes) => setF({ ...f, task_minutes })} />
          </div>
        )}
        <button className="btn" disabled={busy || !changed || !f.name.trim()}>{tx("저장")}</button>
      </form>
      {!isLead && (
        <button className="btn danger" disabled={busy || members <= 2} title={members <= 2 ? tx("팀원은 2명 이상 있어야 해요") : undefined} onClick={async () => {
          if (!sure) { setSure(true); setTimeout(() => setSure(false), 4000); return; }
          setSure(false); setBusy(true);
          try { await api(`/api/bots/${d.bot.id}/terminate`, "POST"); toast(tx("인사팀이 내보내기 결재를 올렸어요. 결재해 주세요.")); onGone(); }
          catch (e) { toast((e as Error).message); setBusy(false); }
        }}>{members <= 2 ? tx("팀원이 2명뿐이라 내보낼 수 없어요") : sure ? tx("정말 {0} 내보낼까요? 한 번 더 누르세요", [josa(d.bot.name, "을/를")]) : tx("팀에서 내보내기 (결재 필요)")}</button>
      )}
    </div>
  );
}

type Hr = {
  calls: number; cap: number | null; pct: number; offMinutes: number | null; coins: number; tokens: number; ai: number; saver: boolean; capped: boolean;
  people: { id: string; name: string; field: string | null; role: string; activity: string; calls: number }[];
};

/** 팀 · 인사: 조직도 + 오늘 AI 사용량(인사팀이 관리) + 출퇴근 + 채용 */
export function TeamDrawer({ st, onClose, onMember, onHire, onSafety, toast }: {
  st: OfficeState; onClose: () => void; onMember: (id: string) => void; onHire: () => void; onSafety: () => void; toast: (m: string) => void;
}) {
  const [hr, setHr] = useState<Hr | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<Hr>("/api/hr").then(setHr).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, []);
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const off = team.filter((b) => b.activity === "offline").length;
  const idle = team.filter((b) => b.activity === "idle").length;
  async function shift(action: "start" | "end") {
    setBusy(true);
    try { await api("/api/office/shift", "POST", { action }); toast(action === "start" ? tx("모두 출근하고 있어요") : tx("쉬는 팀원은 퇴근해요. 팀장은 자리를 지켜요.")); load(); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Drawer title={tx("우리 팀")} onClose={onClose}>
      <TeamList st={st} onMember={onMember} />
      <button className="btn ghost" onClick={onHire} disabled={team.length >= 8}><Icon name="plus" size={17} />{team.length >= 8 ? tx("팀원은 8명까지예요") : tx("팀원 채용하기")}</button>
      <div className="hrbox">
        <div className="row"><span className="fic sm"><Icon name="shield" size={18} /></span><b>{tx("인사팀 아틀라스 · 비용 관리")}</b>
          {hr && <Tip>{tx("{0}퇴근한 팀원은 AI를 쓰지 않아요. 일이 생기면 팀장이 바로 다시 불러요.", [hr.offMinutes ? tx("일이 없는 팀원은 {0} 뒤 자동으로 퇴근해요. ", [minutesText(hr.offMinutes)]) : tx("자동 퇴근이 꺼져 있어요. ")])}</Tip>}</div>
        {!hr ? <span className="muted">{tx("불러오는 중…")}</span> : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span>{tx("오늘 AI 사용")}{" "}<b>{tx("{0}번", [hr.calls])}</b>{hr.cap ? tx(" / {0}번", [hr.cap]) : ""}</span>
              <span className={`pill ${hr.capped ? "bad" : hr.saver ? "warn" : "ok"}`}>{hr.capped ? tx("오늘 한도 도착") : hr.saver ? tx("알뜰 모드") : tx("여유 있어요")}</span>
            </div>
            {hr.cap ? <div className="progress"><i style={{ width: `${Math.min(100, hr.pct)}%` }} /></div> : null}
            {hr.people.filter((p) => p.calls > 0).length > 0 && (
              <div className="usage">
                {hr.people.filter((p) => p.calls > 0).sort((a, b) => b.calls - a.calls).slice(0, 6).map((p) => (
                  <div key={p.id}><span>{p.name}</span><i style={{ width: `${Math.max(4, (p.calls / Math.max(1, hr.calls)) * 100)}%` }} /><small>{p.calls}</small></div>
                ))}
              </div>
            )}
          </>
        )}
        <div className="row">
          <button className="btn small" disabled={busy || off === 0} onClick={() => shift("start")}><Icon name="sun" size={16} />{tx("모두 출근{0}", [off ? ` (${off})` : ""])}</button>
          <button className="btn ghost small" disabled={busy || idle === 0} onClick={() => shift("end")}><Icon name="moon" size={16} />{tx("쉬는 팀원 퇴근{0}", [idle ? ` (${idle})` : ""])}</button>
          <span className="spacer" />
          <button className="btn plain small" onClick={onSafety}>{tx("한도 바꾸기")}</button>
        </div>
      </div>
    </Drawer>
  );
}

/** 팀원 채용 (되돌릴 수 있어서 결재 없이 바로 출근) */
export function HireModal({ kind, onClose, onDone }: { kind: Kind; onClose: () => void; onDone: (m: string) => void }) {
  const PRESETS = [...KINDS[kind].fields.map((f) => ({ name: "", field: f.field, role: f.role, model_tier: f.model_tier as string })),
    { name: tx("링고"), field: tx("번역"), role: tx("글을 다른 나라 말로 옮겨요"), model_tier: "light" }];
  const [f, setF] = useState({ name: "", field: "", role: "", model_tier: "light", days: null as number | null });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal onClose={onClose}>
      <h2>{tx("팀원 채용")}<Tip>{tx("새 팀원은 팀장 밑으로 들어와요. 바로 출근하고, 팀장이 알맞은 일을 맡겨요.")}</Tip></h2>
      <div className="chips">{PRESETS.map((r) => <button key={r.field} className={`chip ${f.field === r.field ? "on" : ""}`} onClick={() => setF({ ...f, ...r, name: f.name || r.name })}>{r.field}</button>)}</div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <label className="field" style={{ flex: 1, minWidth: 120 }}>{tx("이름")}<input className="input" value={f.name} maxLength={20} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field" style={{ flex: 1, minWidth: 120 }}>{tx("분야")}<input className="input" value={f.field} maxLength={20} onChange={(e) => setF({ ...f, field: e.target.value })} placeholder={tx("예: 개발")} /></label>
      </div>
      <label className="field">{tx("하는 일")}<textarea className="textarea" rows={2} value={f.role} maxLength={200} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder={tx("예: 앱 화면을 만들어요")} /></label>
      <div className="field">{tx("AI 종류")}<TierPicker value={f.model_tier} field={f.field} role={f.role} onChange={(t) => setF({ ...f, model_tier: t })} /></div>
      <div className="field">{tx("기간")}<div className="chips">{[null, 7, 14, 30].map((d) => <button key={String(d)} className={`chip ${f.days === d ? "on" : ""}`} onClick={() => setF({ ...f, days: d })}>{d ? tx("{0}일 계약", [d]) : tx("계속")}</button>)}</div></div>
      {err && <p className="error">{err}</p>}
      <button className="btn yellow big" disabled={busy || !f.name.trim() || !f.field.trim() || !f.role.trim()} onClick={async () => {
        setBusy(true); setErr("");
        try { await api("/api/bots/hire", "POST", { ...f, name: f.name.trim(), field: f.field.trim(), role: f.role.trim() }); onDone(tx("{0} 님이 {1} 팀원으로 출근하고 있어요", [f.name.trim(), f.field.trim()])); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{tx("채용하기")}</button>
    </Modal>
  );
}
