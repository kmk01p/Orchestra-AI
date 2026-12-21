"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { when, type Plan } from "@/lib/schedule";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { api, Drawer } from "../ui";
import { DocViewer } from "./Drawers";
import { dday, isOpen, stepState, timeAgo, type Task } from "./types";

type Step = Task & { owner_avatar: number; brief: string; chars: number | null };
type Detail = { id: string; title: string; due_at: string | null; plan: Plan | null; plan_state: string | null; steps: Step[];
  history: { at: string; who: string | null; task: string; type: string; text: string }[]; chapters: { chapter: number; idx: number; title: string; total: number; done: number }[] };

const STATUS = (s: string) => ({ queued: tx("대기"), in_progress: tx("작업 중"), in_review: tx("검수 시작"), awaiting_approval: tx("결재 요청"), done: tx("완료"), failed: tx("멈춤"), cancelled: tx("취소됨") } as Record<string, string>)[s] ?? s;
/** datetime-local 칸에 넣을 값 (보는 사람 시간대) */
export const localInput = (iso: string | null) => { const d = iso ? new Date(iso) : new Date(Date.now() + 86400000); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

/** 기한·취소·다시 하기 버튼 (대화 카드, 작업 탭, 캘린더가 같이 쓴다) */
export function TaskActions({ tasks, toast, onDone }: { tasks: Pick<Task, "id" | "status" | "due_at" | "plan_state" | "start_at" | "resume_at" | "title">[]; toast: (m: string) => void; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"" | "cancel" | "due">("");
  const [due, setDue] = useState("");
  const head = tasks[0];
  if (!head) return null;
  const open = tasks.some(isOpen), proposed = open && tasks.some((t) => t.plan_state === "proposed");
  const stopped = tasks.some((t) => ["failed", "cancelled"].includes(t.status));
  const later = tasks.some((t) => isOpen(t) && [t.start_at, t.resume_at].some((x) => x && new Date(x).getTime() > Date.now()));
  const act = async (b: object, ok: string) => {
    setBusy(true);
    try { await api(`/api/tasks/${head.id}`, "PATCH", b); toast(ok); setAsk(""); onDone?.(); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  if (ask === "cancel") return (
    <div className="askbox">
      <span>{tx("이 작업을 취소할까요? 이미 완료한 결과물은 남아 있어요.")}</span>
      <span className="row" style={{ gap: 6 }}>
        <button className="btn danger small" disabled={busy} onClick={() => act({ action: "cancel", all: true }, tx("작업을 취소했어요"))}>{tx("네, 취소할게요")}</button>
        <button className="btn ghost small" disabled={busy} onClick={() => setAsk("")}>{tx("계속하기")}</button>
      </span>
    </div>
  );
  if (ask === "due") return (
    <form className="askbox" onSubmit={(e) => { e.preventDefault(); if (due) act({ action: "due", due_at: new Date(due).toISOString() }, tx("기한을 바꿨어요")); }}>
      <label className="field">{tx("언제까지 할까요?")}<input className="input" type="datetime-local" value={due} min={localInput(new Date().toISOString())} onChange={(e) => setDue(e.target.value)} /></label>
      <span className="row" style={{ gap: 6 }}><button className="btn yellow small" disabled={busy || !due}>{tx("바꾸기")}</button><button type="button" className="btn ghost small" onClick={() => setAsk("")}>{tx("닫기")}</button></span>
    </form>
  );
  if (!open && !stopped) return null;
  return (
    <div className="row tacts" style={{ gap: 6 }}>
      {proposed && <button className="btn yellow small" disabled={busy} onClick={() => act({ action: "accept" }, tx("시작할게요"))}><Icon name="check" size={15} />{tx("이 일정으로 시작")}</button>}
      {later && !proposed && <button className="btn ghost small" disabled={busy} onClick={() => act({ action: "now" }, tx("지금 바로 할게요"))}>{tx("지금 하기")}</button>}
      {open && <button className="btn ghost small" disabled={busy} onClick={() => { setDue(localInput(head.due_at ?? null)); setAsk("due"); }}>{head.due_at ? tx("기한 바꾸기") : tx("기한 정하기")}</button>}
      {stopped && <button className="btn yellow small" disabled={busy} onClick={() => act({ action: "retry" }, tx("다시 시작했어요"))}>{tx("다시 하기")}</button>}
      {open && <button className="btn plain small" disabled={busy} onClick={() => setAsk("cancel")}>{tx("작업 취소")}</button>}
    </div>
  );
}

/** 기한·비용·검토 기간을 한눈에 */
export function PlanBox({ plan, due }: { plan: Plan; due?: string | null }) {
  const end = due ?? plan.due_at;
  return (
    <dl className="planbox">
      <div><dt>{tx("완료 기한")}</dt><dd><b>{when(end)}</b></dd></div>
      <div><dt>{tx("분량")}</dt><dd>{tx("약 {0}장", [plan.pages])}</dd></div>
      <div><dt>{tx("비용")}</dt><dd>{plan.free ? tx("0원 (무료 AI 약 {0}번)", [plan.calls]) : tx("연결한 유료 AI 요금")}</dd></div>
      {plan.deadline && <div><dt>{tx("자료의 마감")}</dt><dd>{when(plan.deadline)}{new Date(plan.deadline).getTime() - new Date(end).getTime() > 86400000 ? ` · ${tx("검토할 날 {0}일", [Math.floor((new Date(plan.deadline).getTime() - new Date(end).getTime()) / 86400000)])}` : ""}</dd></div>}
    </dl>
  );
}

/** 일정·작업 자세히: 진행 상황, 담당자, 기한, 기록, 결과물 */
export function TaskSheet({ id, onClose, toast, onMember }: { id: string; onClose: () => void; toast: (m: string) => void; onMember?: (id: string) => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const load = () => api<Detail>(`/api/tasks/${id}`).then(setD).catch((e) => { toast((e as Error).message); onClose(); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [id]);
  if (!d) return <Drawer title={tx("불러오는 중…")} onClose={onClose}><p className="muted">{tx("잠깐만요…")}</p></Drawer>;
  const done = d.steps.filter((s) => s.status === "done").length;
  const open = d.steps.some(isOpen);
  const weight = d.steps.reduce((n, s) => n + (s.status === "done" ? 1 : s.sections?.total ? (s.sections.done + s.sections.ok) / (2 * s.sections.total) : s.status === "in_review" ? 0.7 : s.status === "in_progress" ? 0.3 : 0), 0);
  const pct = Math.round((weight / d.steps.length) * 100);
  const dd = d.due_at && open ? dday(d.due_at) : null;
  return (
    <Drawer title={d.title} onClose={onClose}>
      <div className="row" style={{ gap: 6 }}>
        <span className={`pill ${done === d.steps.length ? "ok" : open ? "acc" : ""}`}>{done === d.steps.length ? tx("모두 완료") : open ? tx("진행 {0}%", [pct]) : tx("멈춤")}</span>
        {dd && <span className={`pill ${dd.cls}`}>{dd.label}</span>}
        <span className="muted">{d.due_at ? tx("기한 {0}", [when(d.due_at)]) : tx("정해진 기한 없음")}</span>
      </div>
      <div className="progress"><i style={{ width: `${pct}%` }} /></div>
      {d.plan && <PlanBox plan={d.plan} due={d.due_at} />}
      <TaskActions tasks={d.steps} toast={toast} onDone={load} />
      <section className="wsec flat">
        <h3>{tx("진행 상황과 담당자")}</h3>
        {d.steps.map((s) => {
          const st = stepState(s);
          return (
            <div key={s.id} className="wrow">
              <button className="wface" onClick={() => onMember?.(s.owner_id)} aria-label={tx("{0} 보기", [s.owner])}><Avatar n={s.owner_avatar} /></button>
              <span className="wtext"><b>{s.title}</b>
                <small className="muted">{tx("담당 {0}", [s.owner])}{s.owner_field ? ` (${tx(s.owner_field)})` : ""}{s.reviewer ? ` · ${tx("검수 {0}", [s.reviewer])}` : ""}</small>
                {s.review_note && <small className="tsnote wrapit">“{s.review_note}”</small>}</span>
              <span className="wright"><span className={`pill ${st.cls}`}>{st.label}</span>
                {s.deliverable_id && <button className="btn ghost tiny" onClick={() => setDoc(s.deliverable_id)}><Icon name="book" size={14} />{s.chars ? tx("결과물 ({0}자)", [s.chars.toLocaleString()]) : tx("결과물")}</button>}</span>
            </div>
          );
        })}
      </section>
      {d.chapters.length > 0 && (
        <details className="card" open={open}>
          <summary>{tx("문서 목차 {0}장", [d.chapters.length])}</summary>
          <div className="chaps">{d.chapters.map((c) => <div key={c.idx}><span>{c.chapter + 1}. {c.title}</span><small className={c.done === c.total ? "okc" : "muted"}>{c.done === c.total ? tx("완료") : `${c.done}/${c.total}`}</small></div>)}</div>
        </details>
      )}
      <details className="card"><summary>{tx("맡긴 내용")}</summary>{d.steps.map((s) => <p key={s.id} className="brief">{d.steps.length > 1 ? `[${s.title}]\n` : ""}{s.brief}</p>)}</details>
      <details className="card">
        <summary>{tx("진행 기록 {0}개", [d.history.length])}</summary>
        <div className="timeline">{d.history.map((h, i) => <div key={i}><small className="muted">{timeAgo(h.at)}{h.who ? ` · ${h.who}` : ""}</small> {h.type === "status" ? `${h.task}: ${STATUS(h.text)}` : h.text}</div>)}</div>
      </details>
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </Drawer>
  );
}
