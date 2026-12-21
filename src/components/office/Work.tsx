"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { api } from "../ui";
import { ApprovalCard, DocViewer } from "./Drawers";
import { TaskActions, TaskSheet } from "./TaskSheet";
import { dday, stepState, timeAgo, type OfficeState, type Task } from "./types";

type Out = { id: string; title: string; version: number; created_at: string; task_status: string; owner: string; avatar: number; project: string; source: string };

/**
 * 작업 탭: 지금 팀이 하는 일을 한눈에.
 * 결재 기다림 → 작업 중 → 시작 대기 → 완료 순서, 그리고 결과물 모음.
 */
export function WorkTab({ st, toast, onMember, onRecipes }: { st: OfficeState; toast: (m: string) => void; onMember: (id: string) => void; onRecipes: () => void }) {
  const [view, setView] = useState<"now" | "out">("now");
  const [busy, setBusy] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const waiting = st.tasks.filter((t) => t.status === "awaiting_approval");
  const doing = st.tasks.filter((t) => ["in_progress", "in_review"].includes(t.status) || (t.status === "queued" && t.dispatched));
  const ready = st.tasks.filter((t) => t.status === "queued" && !t.dispatched);
  const ended = st.tasks.filter((t) => ["done", "failed", "cancelled"].includes(t.status)).slice(0, 12);
  const loose = st.approvals.filter((a) => !a.task_id || !waiting.some((t) => t.id === a.task_id));
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); } catch (e) { toast((e as Error).message); } finally { setBusy(""); }
  };
  const row = (t: Task, extra?: React.ReactNode) => {
    const s = stepState(t);
    const b = st.bots.find((x) => x.id === t.owner_id);
    return (
      <div key={t.id} className="wrow">
        <button className="wface" onClick={() => b && onMember(b.id)} aria-label={tx("{0} 보기", [t.owner])}><Avatar n={b?.avatar ?? 0} /></button>
        <span className="wtext">
          <button className="wname" onClick={() => setSheet(t.id)}><b>{t.title}</b></button>
          <small className="muted">{t.owner}{t.owner_field ? ` (${t.owner_field})` : ""}{t.reviewer ? tx(" → {0} 검수", [t.reviewer]) : ""} · {t.project} · {timeAgo(t.updated_at)}</small>
          {t.depends_title && t.status === "queued" && <small className="chain">{tx("앞 단계: {0}", [t.depends_title])}</small>}
        </span>
        <span className="wright">
          <span className={`pill ${s.cls}`}>{s.label}</span>
          {t.due_at && !["done", "cancelled"].includes(t.status) && (() => { const x = dday(t.due_at); return <span className={`pill ${x.cls}`}>{x.label}</span>; })()}
          {t.deliverable_id && <button className="btn plain tiny" onClick={() => setDoc(t.deliverable_id)}>{tx("결과물")}</button>}
          {extra}
        </span>
      </div>
    );
  };
  return (
    <div className="worktab">
      <div className="whead">
        <h1>{tx("작업")}</h1><span className="spacer" />
        <div className="seg">
          <button className={view === "now" ? "on" : ""} onClick={() => setView("now")}>{tx("진행")}</button>
          <button className={view === "out" ? "on" : ""} onClick={() => setView("out")}>{tx("결과물")}</button>
        </div>
      </div>
      {view === "out" ? <Outputs /> : (
        <div className="stack">
          {(waiting.length > 0 || loose.length > 0) && (
            <section className="wsec">
              <h3><Icon name="stamp" size={17} />{tx("결재 기다림")}{" "}<span>{st.approvals.length}</span></h3>
              <p className="muted small">{tx("되돌릴 수 없는 일(배포·외부 발송·결제·내보내기)만 여기로 와요.")}</p>
              {st.approvals.map((a) => <ApprovalCard key={a.id} a={a} onDone={toast} />)}
            </section>
          )}
          <section className="wsec">
            <h3><Icon name="bolt" size={17} />{tx("작업 중")}{" "}<span>{doing.length}</span></h3>
            {doing.length === 0 ? <p className="muted small">{tx("지금 하는 일이 없어요. 대화 탭에서 팀장에게 일을 맡겨 보세요.")}</p> : doing.map((t) => row(t, <button className="btn plain tiny" disabled={busy === t.id} onClick={() => setSheet(t.id)}>{t.plan_state === "proposed" ? tx("기한 확인") : tx("자세히·취소")}</button>))}
          </section>
          {ready.length > 0 && (
            <section className="wsec">
              <h3><Icon name="play" size={17} />{tx("시작 대기")}{" "}<span>{ready.length}</span></h3>
              <p className="muted small">{tx("회의에서 정한 후속 일이에요. 시작을 누르면 팀원이 바로 일해요.")}</p>
              {ready.map((t) => row(t, (
                <span className="row" style={{ gap: 4 }}>
                  <button className="btn yellow tiny" disabled={busy === t.id} onClick={() => act(t.id, () => api(`/api/tasks/${t.id}`, "POST"), tx("\"{0}\" 시작했어요", [t.title]))}>{tx("시작")}</button>
                  <button className="btn plain tiny" aria-label={tx("지우기")} disabled={busy === t.id} onClick={() => act(t.id, () => api(`/api/tasks/${t.id}`, "DELETE"), tx("지웠어요"))}><Icon name="trash" size={14} /></button>
                </span>
              )))}
            </section>
          )}
          <section className="wsec">
            <h3><Icon name="check" size={17} />{tx("완료한 일")}{" "}<span>{ended.length}</span></h3>
            {ended.length === 0 ? <p className="muted small">{tx("아직 완료한 일이 없어요.")}</p> : ended.map((t) => row(t, ["failed", "cancelled"].includes(t.status) ? <TaskActions tasks={[t]} toast={toast} /> : undefined))}
          </section>
          <button className="btn ghost" onClick={onRecipes}><Icon name="layers" size={17} />{tx("레시피로 여러 단계 한 번에 맡기기")}</button>
        </div>
      )}
      {sheet && <TaskSheet id={sheet} toast={toast} onMember={onMember} onClose={() => setSheet(null)} />}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

function Outputs() {
  const [list, setList] = useState<Out[] | null>(null);
  const [q, setQ] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  useEffect(() => {
    const load = () => api<{ deliverables: Out[] }>("/api/deliverables").then((r) => setList(r.deliverables)).catch(() => setList([]));
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, []);
  const shown = (list ?? []).filter((d) => !q || `${d.title} ${d.owner} ${d.project}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("제목이나 팀원 이름으로 찾기")} />
      {list === null && <p className="muted">{tx("불러오는 중…")}</p>}
      {list?.length === 0 && <div className="card muted">{tx("아직 결과물이 없어요. 팀장에게 일을 맡기면 여기에 모여요.")}</div>}
      {shown.map((d) => (
        <button key={d.id} className="list-btn" onClick={() => setDoc(d.id)}>
          <span className="row" style={{ flexWrap: "nowrap" }}>
            <span style={{ width: 34, flex: "none" }}><Avatar n={d.avatar} /></span>
            <span style={{ display: "grid" }}><b>{d.source === "meeting" ? tx("회의록 · ") : ""}{d.title}</b><small className="muted">{d.owner} · {d.project} · {timeAgo(d.created_at)}</small></span>
          </span>
          <span className={`pill ${d.task_status === "done" ? "ok" : ""}`}>{d.task_status === "done" ? tx("완료") : d.task_status === "awaiting_approval" ? tx("결재 대기") : d.task_status === "cancelled" ? tx("취소됨") : tx("작업 중")}</span>
        </button>
      ))}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}
