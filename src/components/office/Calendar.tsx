"use client";
import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dayKey, fromKst, kst, repeatText, when } from "@/lib/schedule";
import { Icon } from "../Icon";
import { api, Drawer } from "../ui";
import { TaskSheet } from "./TaskSheet";
import { DAY_NAMES, dday, timeAgo, type OfficeState } from "./types";

type CTask = { id: string; title: string; due_at: string | null; start_at: string | null; resume_at: string | null; deadline: string | null; deadline_from: string | null; proposed: boolean; steps: number; done: number; statuses: string[]; owners: string[] };
type CEvent = { id: string; title: string; starts_at: string; minutes: number; note: string; created_by: string };
type CRoutine = { id: string; text: string; at_time: string; days: number[]; month_day: number | null; enabled: boolean; last_run_at: string | null; bot: string };
type Month = { tasks: CTask[]; events: CEvent[]; routines: CRoutine[]; runs: { routine: string; at: string }[] };
type Item = { key: string; at: string; kind: "due" | "start" | "deadline" | "event" | "routine"; title: string; sub: string; cls: string; state?: string; task?: CTask; event?: CEvent; routine?: CRoutine };

const stateOf = (t: CTask) => t.done === t.steps ? { t: tx("완료"), c: "ok" } : t.statuses.every((s) => ["cancelled", "done"].includes(s)) ? { t: tx("취소됨"), c: "" } : t.statuses.includes("failed") ? { t: tx("멈춤"), c: "bad" }
  : t.proposed ? { t: tx("기한 확인 기다림"), c: "warn" } : t.statuses.includes("awaiting_approval") ? { t: tx("결재 기다림"), c: "warn" } : t.statuses.some((s) => ["in_progress", "in_review"].includes(s)) ? { t: tx("작업 중"), c: "acc" } : { t: tx("대기"), c: "" };

/** 캘린더 탭: 기한 있는 작업, 예약, 반복 업무, 팀 일정을 달력으로. 누르면 진행 상황과 담당자까지 */
export function CalendarTab({ st, toast, onMember, onRoutines }: { st: OfficeState; toast: (m: string) => void; onMember: (id: string) => void; onRoutines: () => void }) {
  const today = dayKey(new Date());
  const [ym, setYm] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const [d, setD] = useState<Month | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [add, setAdd] = useState(false);
  const load = useCallback(() => api<Month>(`/api/calendar/month?m=${ym}`).then(setD).catch(() => {}), [ym]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const items = useMemo(() => {
    const out: Item[] = [];
    for (const t of d?.tasks ?? []) {
      const s = stateOf(t), sub = t.owners.join(" · ");
      if (t.due_at) out.push({ key: `d${t.id}`, at: t.due_at, kind: "due", title: t.title, sub: tx("기한 · 담당 {0}", [sub]), cls: s.c || "soft", state: s.t, task: t });
      if (t.start_at) out.push({ key: `s${t.id}`, at: t.start_at, kind: "start", title: t.title, sub: tx("예약 시작 · 담당 {0}", [sub]), cls: "acc", state: s.t, task: t });
      if (t.deadline) out.push({ key: `x${t.id}`, at: t.deadline, kind: "deadline", title: tx("제출 마감: {0}", [t.title]), sub: t.deadline_from ?? "", cls: "bad", task: t });
    }
    for (const e of d?.events ?? []) out.push({ key: `e${e.id}`, at: e.starts_at, kind: "event", title: e.title, sub: e.minutes === 0 ? tx("하루 종일") : tx("일정 · {0}분", [e.minutes]), cls: "ev", event: e });
    for (const r of d?.runs ?? []) { const x = d!.routines.find((y) => y.id === r.routine); if (x) out.push({ key: `r${x.id}${r.at}`, at: r.at, kind: "routine", title: x.text, sub: tx("반복 업무 · {0}", [repeatText({ days: x.days, at: x.at_time, monthDay: x.month_day })]), cls: "rt", routine: x }); }
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }, [d]);
  // 하루 종일 일정은 UTC 자정으로 저장돼 있어서 그 날짜 그대로 쓴다
  const keyOf = (i: Item) => (i.event?.minutes === 0 ? i.at.slice(0, 10) : dayKey(new Date(i.at)));
  const by = useMemo(() => { const m = new Map<string, Item[]>(); for (const i of items) { const k = keyOf(i); m.set(k, [...(m.get(k) ?? []), i]); } return m; }, [items]);

  const [y, m] = ym.split("-").map(Number);
  const first = kst(fromKst(y, m, 1)).dow;
  const weeks = Math.ceil((first + new Date(Date.UTC(y, m, 0)).getUTCDate()) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => dayKey(fromKst(y, m, 1 - first + i, 12)));
  const move = (n: number) => { const k = dayKey(fromKst(y, m + n, 1, 12)); setYm(k.slice(0, 7)); setDay(k.slice(0, 7) === today.slice(0, 7) ? today : k); };
  const list = by.get(day) ?? [];
  const soon = (st.tasks.filter((t) => t.due_at && ["queued", "in_progress", "in_review", "awaiting_approval"].includes(t.status) && (!t.group_id || t.group_id === t.id || !st.tasks.some((x) => x.id === t.group_id && x.status !== "done")))
    .filter((t, i, a) => a.findIndex((x) => (x.group_id ?? x.id) === (t.group_id ?? t.id)) === i)).sort((a, b) => a.due_at!.localeCompare(b.due_at!)).slice(0, 5);
  const [, mm, dd] = day.split("-").map(Number);
  const line = (i: Item) => (
    <button key={i.key} className="agrow" onClick={() => setOpen(i)}>
      <i className={`bar ${i.cls}`} />
      <span className="agtime">{i.event?.minutes === 0 ? tx("종일") : when(i.at).slice(-5)}</span>
      <span className="wtext"><b>{i.title}</b><small className="muted">{i.sub}</small></span>
      {i.state && <span className={`pill ${i.cls === "soft" ? "" : i.cls}`}>{i.state}</span>}
      <Icon name="chevron" size={16} />
    </button>
  );
  return (
    <div className="worktab calpage">
      <div className="whead">
        <h1>{tx("캘린더")}</h1><span className="spacer" />
        <button className="btn ghost small" onClick={onRoutines}><Icon name="clock" size={15} />{tx("반복 업무")}</button>
        <button className="btn yellow small" onClick={() => setAdd(true)}><Icon name="plus" size={15} />{tx("일정 추가")}</button>
      </div>
      <div className="calgrid">
        <section className="wsec">
          <div className="calhead">
            <button className="iconbtn" aria-label={tx("지난달")} onClick={() => move(-1)}><span className="flip"><Icon name="chevron" /></span></button>
            <b>{tx("{0}년 {1}월", [y, m])}</b>
            <button className="iconbtn" aria-label={tx("다음 달")} onClick={() => move(1)}><Icon name="chevron" /></button>
            <span className="spacer" />
            {day !== today && <button className="btn plain small" onClick={() => { setYm(today.slice(0, 7)); setDay(today); }}>{tx("오늘로")}</button>}
          </div>
          <div className="cal" role="grid" aria-label={tx("{0}년 {1}월", [y, m])}>
            {DAY_NAMES.map((n, i) => <span key={i} className={`dow ${i === 0 ? "sun" : ""}`}>{n}</span>)}
            {cells.map((k) => {
              const its = by.get(k) ?? [];
              return (
                <button key={k} role="gridcell" aria-selected={k === day} aria-label={`${Number(k.slice(5, 7))}/${Number(k.slice(8))}${its.length ? ` · ${tx("일정 {0}개", [its.length])}` : ""}`}
                  className={`cday ${k.slice(0, 7) !== ym ? "out" : ""} ${k === today ? "today" : ""} ${k === day ? "on" : ""}`} onClick={() => setDay(k)}>
                  <span className="num">{Number(k.slice(8))}</span>
                  {its.slice(0, 3).map((i) => <span key={i.key} className={`cev ${i.cls}`}><em>{i.title}</em></span>)}
                  {its.length > 3 && <small className="more">+{its.length - 3}</small>}
                </button>
              );
            })}
          </div>
          <div className="legend"><span><i className="bar acc" />{tx("작업 기한·예약")}</span><span><i className="bar ok" />{tx("완료")}</span><span><i className="bar bad" />{tx("제출 마감")}</span><span><i className="bar rt" />{tx("반복 업무")}</span><span><i className="bar ev" />{tx("일정")}</span></div>
        </section>
        <div className="stack">
          <section className="wsec">
            <h3>{tx("{0}월 {1}일", [mm, dd])}{day === today ? ` · ${tx("오늘")}` : ""} <span>{list.length}</span></h3>
            {d === null ? <p className="muted small">{tx("불러오는 중…")}</p> : list.length === 0 ? <p className="muted small">{tx("이 날은 일정이 없어요.")}</p> : list.map(line)}
          </section>
          <section className="wsec">
            <h3><Icon name="clock" size={17} />{tx("다가오는 기한")} <span>{soon.length}</span></h3>
            {soon.length === 0 ? <p className="muted small">{tx("기한이 있는 일이 없어요. 대화에서 \"금요일까지 보고서 써줘\"처럼 말하면 여기에 들어와요.")}</p>
              : soon.map((t) => { const x = dday(t.due_at!); return (
                <button key={t.id} className="agrow" onClick={() => setOpen({ key: t.id, at: t.due_at!, kind: "due", title: t.title, sub: "", cls: "", task: { id: t.id } as CTask })}>
                  <span className={`pill ${x.cls}`}>{x.label}</span><span className="wtext"><b>{t.title}</b><small className="muted">{when(t.due_at!)} · {t.owner}</small></span><Icon name="chevron" size={16} />
                </button>); })}
          </section>
        </div>
      </div>
      {open?.task && <TaskSheet id={open.task.id} toast={toast} onMember={onMember} onClose={() => { setOpen(null); load(); }} />}
      {open?.event && (
        <Drawer title={open.event.title} onClose={() => setOpen(null)}>
          <p style={{ margin: 0 }}><b>{open.event.minutes === 0 ? `${tx("{0}월 {1}일", open.event.starts_at.slice(5, 10).split("-").map(Number))} ${tx("하루 종일")}` : when(open.event.starts_at)}</b>{open.event.minutes > 0 && <span className="muted"> · {tx("{0}분", [open.event.minutes])}</span>}</p>
          {open.event.note && <p className="brief">{open.event.note}</p>}
          <p className="muted small">{open.event.created_by === "team" ? tx("팀장이 대화에서 넣은 일정이에요.") : tx("직접 넣은 일정이에요.")}</p>
          <button className="btn danger" onClick={async () => { try { await api(`/api/calendar/${open.event!.id}`, "DELETE"); toast(tx("일정을 지웠어요")); setOpen(null); load(); } catch (e) { toast((e as Error).message); } }}>{tx("일정 지우기")}</button>
        </Drawer>
      )}
      {open?.routine && (
        <Drawer title={tx("반복 업무")} onClose={() => setOpen(null)}>
          <p className="brief">{open.routine.text}</p>
          <dl className="planbox">
            <div><dt>{tx("언제")}</dt><dd><b>{repeatText({ days: open.routine.days, at: open.routine.at_time, monthDay: open.routine.month_day })}</b></dd></div>
            <div><dt>{tx("이번 실행")}</dt><dd>{when(open.at)}</dd></div>
            <div><dt>{tx("맡은 사람")}</dt><dd>{tx("{0} (알맞은 팀원에게 나눠 줘요)", [open.routine.bot])}</dd></div>
            <div><dt>{tx("마지막 실행")}</dt><dd>{open.routine.last_run_at ? timeAgo(open.routine.last_run_at) : tx("아직 실행 전")}</dd></div>
          </dl>
          <button className="btn yellow" onClick={() => { setOpen(null); onRoutines(); }}>{tx("고치기·끄기")}</button>
        </Drawer>
      )}
      {add && <AddEvent day={day} onClose={() => setAdd(false)} onDone={() => { setAdd(false); toast(tx("일정을 넣었어요")); load(); }} />}
    </div>
  );
}

function AddEvent({ day, onClose, onDone }: { day: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ title: "", date: day, time: "10:00", all: false, minutes: 60, note: "" });
  const [err, setErr] = useState("");
  return (
    <Drawer title={tx("일정 추가")} onClose={onClose}>
      <form style={{ display: "grid", gap: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/calendar", "POST", { action: "add", title: f.title.trim(), starts_at: f.all ? `${f.date}T00:00:00Z` : `${f.date}T${f.time}:00+09:00`, minutes: f.all ? 0 : f.minutes, note: f.note });
          onDone();
        } catch (x) { setErr((x as Error).message); }
      }}>
        <label className="field">{tx("제목")}<input className="input" autoFocus value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tx("예: 투자자 미팅")} /></label>
        <label className="field">{tx("날짜")}<input className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={f.all} onChange={(e) => setF({ ...f, all: e.target.checked })} />{tx("하루 종일")}</label>
        {!f.all && <label className="field">{tx("시간")}<input className="input" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>}
        <label className="field">{tx("메모")}<textarea className="textarea" value={f.note} maxLength={1000} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
        <button className="btn yellow" disabled={!f.title.trim() || !f.date}>{tx("넣기")}</button>
        <p className="muted small">{tx("팀에게 시킬 일이면 대화에서 \"금요일까지 ○○ 해줘\"라고 말해 주세요. 기한까지 알아서 해요.")}</p>
      </form>
    </Drawer>
  );
}
