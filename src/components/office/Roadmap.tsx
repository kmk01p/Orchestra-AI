"use client";
import { tx } from "@/lib/i18n";
import { amount, weekPick } from "@/lib/road";
import { useState } from "react";
import { Icon } from "../Icon";
import { api, Tip } from "../ui";
import { Know, startAll, Step, type Metric, type Suggestions, type useSuggestions } from "./Suggest";

type Toast = (m: string) => void;
type Act = (fn: () => Promise<unknown>, ok: string, after?: () => void) => Promise<void>;

/**
 * 로드맵: 처음부터 끝까지의 단계와 지금 위치, 이번 주 할 일, 빠지기 쉬운 것, 목표 숫자를 한곳에서 본다.
 * 팀장이 먼저 채워 두고, 대표는 고르고 누르기만 한다.
 */
export function RoadmapTab({ sug, toast, onStarted }: { sug: ReturnType<typeof useSuggestions>; toast: Toast; onStarted: () => void }) {
  const { data, load } = sug;
  const [busy, setBusy] = useState(false), [pick, setPick] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null);
  const act: Act = async (fn, ok, after) => { setBusy(true); try { await fn(); toast(ok); await load(); after?.(); } catch (e) { toast((e as Error).message); } setBusy(false); };
  if (!data) return <div className="worktab roadtab"><p className="muted">{tx("불러오는 중…")}</p></div>;
  const now = data.stages.find((s) => s.now), cur = data.stages.find((s) => s.name === pick) ?? now;
  const behind = data.metrics.filter((m) => m.state === "behind");
  const lead = data.items.filter((s) => s.state === "open" && behind.some((m) => s.title.includes(`'${m.name}'`))).map((s) => s.id);
  const week = weekPick(data.items, lead), doing = data.items.filter((s) => s.state === "doing");
  const steps = data.items.filter((s) => !cur || s.phase === cur.name);
  const ask = (b: object, ok: string) => act(() => api("/api/suggestions", "POST", b), ok);
  return (
    <div className="worktab roadtab">
      <div className="whead"><h1>{tx("로드맵")}</h1><span className="spacer" />
        <button className="btn ghost small" disabled={busy || data.pending} onClick={() => ask({ check: true }, tx("팀장이 지금까지의 결과를 점검해요"))}><Icon name="search" size={15} />{tx("전체 점검받기")}</button>
        <button className="btn ghost small" disabled={busy || data.pending} onClick={() => ask({}, tx("지금까지 한 일을 보고 다시 찾아볼게요"))}><Icon name="refresh" size={15} />{tx("새로 제안받기")}</button>
      </div>
      {data.pending && <p className="muted small sgwait"><span className="spin" aria-hidden />{tx("팀장이 살펴보고 할 일을 정리하는 중이에요…")}</p>}
      {!data.items.length && !data.pending && <div className="card"><p>{tx("아직 로드맵이 없어요. [새로 제안받기]를 누르면 팀장이 이 분야를 살펴보고 처음부터 끝까지의 순서를 만들어요.")}</p></div>}

      {data.stages.length > 0 && (
        <ol className="rdtrack" aria-label={tx("단계")}>
          {data.stages.map((s, i) => (
            <li key={s.name} className={`${s.now ? "now" : s.passed ? "passed" : ""} ${cur?.name === s.name ? "on" : ""}`}>
              <button type="button" aria-pressed={cur?.name === s.name} onClick={() => setPick(s.name)}>
                <i>{s.passed ? <Icon name="check" size={14} /> : i + 1}</i><b>{s.name}</b><small>{s.now ? tx("지금 여기") : s.total ? `${s.done}/${s.total}` : ""}</small>
              </button>
            </li>
          ))}
        </ol>
      )}

      {data.items.length > 0 && (
        <section className="card rdweek">
          <div className="row"><h2>{tx("이번 주에는 이걸 하세요")}</h2><span className="spacer" />{doing.length > 0 && <span className="pill acc">{tx("하는 중 {0}", [doing.length])}</span>}</div>
          {week.length ? <>
            <ul className="rdpicks">{week.map((s, i) => <li key={s.id}><i>{i + 1}</i><span className="fl"><b>{s.title}</b>{s.why && <Tip>{s.why}</Tip>}</span></li>)}</ul>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn yellow" disabled={busy} onClick={() => act(() => startAll(week.map((s) => s.id)), tx("맡겼어요. 팀장이 바로 시작해요."), onStarted)}><Icon name="play" size={15} />{week.length > 1 ? tx("{0}가지 모두 시작하기", [week.length]) : tx("시작하기")}</button>
              <button className="btn ghost" disabled={busy || data.pending} onClick={() => ask({ week: true }, tx("팀장이 이번 주 계획을 세워서 대화방에 올려요"))}>{tx("팀장에게 이번 주 계획 받기")}</button>
            </div>
          </> : <p className="muted">{doing.length ? tx("맡긴 일을 하는 중이에요. 끝나면 다음 일을 제안할게요.") : tx("순서표의 일을 모두 끝냈어요. [새로 제안받기]를 누르면 다음 단계를 찾아볼게요.")}</p>}
          <label className="row small muted rdauto"><input type="checkbox" checked={data.auto} onChange={(e) => ask({ auto: e.target.checked }, tx("저장했어요"))} />{tx("팀장이 먼저 제안하기")}<Tip>{tx("팀장이 매주 계획을 세우고, 하루에 한 번 점검해서 먼저 제안해요.")}</Tip></label>
        </section>
      )}

      {cur && (
        <section className="card rdstage">
          <div className="row"><h2>{cur.name}</h2>{cur.now && <span className="pill acc">{tx("지금 여기")}</span>}<span className="spacer" />{cur.total > 0 && <span className="muted small">{tx("{0}/{1} 끝남", [cur.done, cur.total])}</span>}</div>
          {cur.total > 0 && <div className="progress thin"><i style={{ width: `${(cur.done / cur.total) * 100}%` }} /></div>}
          {cur.done_when && <p className="rddone"><Icon name="check" size={15} /><span>{tx("이 단계의 끝: {0}", [cur.done_when])}</span></p>}
          <div className="rdsteps">{steps.map((s, i) => <Step key={s.id} s={s} n={i + 1} open={open === s.id} onOpen={() => setOpen(open === s.id ? null : s.id)} onChanged={load} toast={toast} />)}</div>
        </section>
      )}

      {data.checks.length > 0 && <Checks data={data} act={act} busy={busy} onStarted={onStarted} />}
      {data.metrics.length > 0 && <Metrics data={data} act={act} busy={busy} onStarted={onStarted} />}
      {data.know.length > 0 && <section className="card"><h2>{tx("꼭 알아 둘 것")}</h2><Know data={data} /></section>}
    </div>
  );
}

/** 빠지기 쉬운 것: 지금 챙길 것을 먼저, 나머지는 접어 둔다 */
function Checks({ data, act, busy, onStarted }: { data: Suggestions; act: Act; busy: boolean; onStarted: () => void }) {
  const [all, setAll] = useState(false), [add, setAdd] = useState("");
  const due = new Set(data.due.map((c) => c.id)), done = data.checks.filter((c) => c.state !== "open").length;
  const first = data.due.length ? data.due : [], list = all ? [...first, ...data.checks.filter((c) => !due.has(c.id))] : first;
  const set = (id: string, state: string, ok: string) => act(() => api(`/api/checks/${id}`, "PATCH", { state }), ok);
  return (
    <section className="card rdchecks">
      <div className="row"><h2 className="fl">{tx("빠뜨리기 쉬운 것")}<Tip>{data.due.length ? tx("지금 챙겨 두면 좋은 것이 {0}가지 있어요. 이미 했으면 눌러서 표시해 주세요.", [data.due.length]) : tx("지금 단계에서 챙길 것은 다 챙겼어요.")}</Tip></h2><span className="spacer" /><span className="muted small">{tx("{0}/{1} 챙김", [done, data.checks.length])}</span></div>
      <ul className="rdlist">{list.map((c) => (
        <li key={c.id} className={c.state}>
          <button type="button" className="rdbox" role="checkbox" aria-checked={c.state === "done"} aria-label={c.title} disabled={busy} onClick={() => set(c.id, c.state === "open" ? "done" : "open", c.state === "open" ? tx("챙긴 것으로 표시했어요") : tx("다시 챙길 것으로 돌렸어요"))}>{c.state === "done" && <Icon name="check" size={14} />}</button>
          <div><b>{c.title}</b>{c.must && c.state === "open" && <span className="pill bad">{tx("꼭 필요")}</span>}{c.state === "na" && <span className="pill">{tx("해당 없음")}</span>}{!due.has(c.id) && c.state === "open" && c.stage && <span className="pill">{c.stage}</span>}
            {c.why && <small>{c.why}</small>}
            {(c.where_to || c.url) && <small>{tx("확인할 곳:")} {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.where_to || c.url}</a> : c.where_to}</small>}
            {c.state === "open" && <span className="row" style={{ gap: 6 }}>
              <button type="button" className="btn ghost small" disabled={busy} onClick={() => act(() => api(`/api/checks/${c.id}`, "POST", {}), tx("맡겼어요. 팀장이 바로 시작해요."), onStarted)}>{tx("팀에게 준비 맡기기")}</button>
              <button type="button" className="btn plain small" disabled={busy} onClick={() => set(c.id, "na", tx("목록에서 뺐어요"))}>{tx("해당 없음")}</button></span>}
          </div>
        </li>))}</ul>
      {data.checks.length > first.length && <button type="button" className="btn plain small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? tx("접기") : tx("{0}개 모두 보기", [data.checks.length])}</button>}
      {all && <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (add.trim()) act(() => api("/api/checks", "POST", { title: add.trim(), stage: data.stages.find((s) => s.now)?.name ?? "" }), tx("더했어요"), () => setAdd("")); }}>
        <input className="input" style={{ flex: 1 }} value={add} maxLength={160} onChange={(e) => setAdd(e.target.value)} placeholder={tx("챙길 것 직접 더하기")} aria-label={tx("챙길 것 직접 더하기")} /><button className="btn ghost small" disabled={busy || !add.trim()}>{tx("더하기")}</button></form>}
      <p className="muted small">{tx("법과 제도는 바뀔 수 있으니 중요한 결정 전에는 담당 기관에서 한 번 더 확인하세요.")}</p>
    </section>
  );
}

function Metrics({ data, act, busy, onStarted }: { data: Suggestions; act: Act; busy: boolean; onStarted: () => void }) {
  const [add, setAdd] = useState<{ name: string; unit: string; better: "up" | "down"; every: "week" | "month" } | null>(null);
  return (
    <section className="card rdmetrics">
      <div className="row"><h2>{tx("목표 숫자")}</h2><span className="spacer" /><button type="button" className="btn plain small" onClick={() => setAdd(add ? null : { name: "", unit: "", better: "up", every: "week" })}><Icon name="plus" size={15} />{tx("숫자 더하기")}</button></div>
      <p className="muted small">{tx("목표를 정하고 가끔 숫자를 적어 주세요. 뒤처지면 팀장이 따라잡을 방법을 먼저 제안해요.")}</p>
      {add && <form className="rdadd" onSubmit={(e) => { e.preventDefault(); act(() => api("/api/metrics", "POST", add), tx("더했어요"), () => setAdd(null)); }}>
        <input className="input" required maxLength={60} value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} placeholder={tx("이름 (예: 상담 신청 수)")} aria-label={tx("이름")} />
        <input className="input" maxLength={12} value={add.unit} onChange={(e) => setAdd({ ...add, unit: e.target.value })} placeholder={tx("단위 (예: 건)")} aria-label={tx("단위")} />
        <select className="input" value={add.better} onChange={(e) => setAdd({ ...add, better: e.target.value as "up" })} aria-label={tx("좋은 방향")}><option value="up">{tx("많을수록 좋아요")}</option><option value="down">{tx("적을수록 좋아요")}</option></select>
        <select className="input" value={add.every} onChange={(e) => setAdd({ ...add, every: e.target.value as "week" })} aria-label={tx("적는 때")}><option value="week">{tx("매주 적기")}</option><option value="month">{tx("매달 적기")}</option></select>
        <button className="btn yellow small" disabled={busy || !add.name.trim()}>{tx("더하기")}</button></form>}
      <div className="rdgrid">{data.metrics.map((m) => <MetricCard key={m.id} m={m} today={data.today} act={act} busy={busy} onStarted={onStarted} />)}</div>
    </section>
  );
}

const num = (s: string) => { const n = Number(s.replace(/[,\s]/g, "")); return s.trim() && Number.isFinite(n) ? n : null; };
function MetricCard({ m, today, act, busy, onStarted }: { m: Metric; today: string; act: Act; busy: boolean; onStarted: () => void }) {
  const last = m.entries.at(-1);
  const [goal, setGoal] = useState(false), [target, setTarget] = useState(m.target === null ? "" : String(m.target)), [due, setDue] = useState(m.due ?? "");
  const [value, setValue] = useState(""), [hist, setHist] = useState(false);
  const save = (b: object, ok: string, after: () => void) => act(() => api(`/api/metrics/${m.id}`, "PATCH", b), ok, after);
  const pill = m.state === "hit" ? <span className="pill ok">{tx("목표 달성")}</span> : m.state === "behind" ? <span className="pill bad">{tx("뒤처졌어요")}</span> : m.state === "ok" ? <span className="pill acc">{tx("잘 가고 있어요")}</span> : null;
  const editing = goal || m.target === null;
  return (
    <div className={`rdmetric ${m.state}`}>
      <div className="row"><b>{m.name}</b><span className="spacer" />{pill}</div>
      <div className="rdval"><strong>{last ? amount(last.value, m.unit) : "–"}</strong>{m.target !== null && !goal && <button type="button" className="link" onClick={() => { setTarget(String(m.target)); setGoal(true); }}>{m.due ? tx("목표 {0}, {1}까지", [amount(m.target, m.unit), m.due.slice(2).replaceAll("-", ".")]) : tx("목표 {0}", [amount(m.target, m.unit)])}</button>}</div>
      {m.entries.length > 1 && <Spark m={m} />}
      {editing ? <form className="rdform" onSubmit={(e) => { e.preventDefault(); const t = num(target); if (t !== null) save({ target: t, due: due || null }, tx("목표를 정했어요"), () => setGoal(false)); }}>
        <input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={m.unit ? tx("목표 ({0})", [m.unit]) : tx("목표")} aria-label={tx("{0} 목표", [m.name])} />
        <input className="input" type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} aria-label={tx("언제까지")} title={tx("언제까지 (선택)")} />
        <button className="btn ghost small" disabled={busy || num(target) === null}>{tx("목표 정하기")}</button></form>
        : <form className="rdform" onSubmit={(e) => { e.preventDefault(); const v = num(value); if (v !== null) save({ value: v }, tx("적었어요"), () => setValue("")); }}>
          <input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={m.every === "week" ? tx("이번 주 숫자") : tx("이번 달 숫자")} aria-label={tx("{0} 지금 숫자", [m.name])} />
          <button className="btn ghost small" disabled={busy || num(value) === null}>{tx("적기")}</button></form>}
      {m.state === "behind" && <div className="rdlow"><small>{m.expect !== null && m.expect !== m.target ? tx("오늘쯤 {0}이어야 해요. ", [amount(m.expect, m.unit)]) : ""}{m.guide}</small>
        <button type="button" className="btn yellow small" disabled={busy} onClick={() => act(() => api(`/api/metrics/${m.id}`, "POST", {}), tx("맡겼어요. 팀장이 바로 시작해요."), onStarted)}>{tx("따라잡을 방법 맡기기")}</button></div>}
      {m.state !== "behind" && m.guide && <small className="muted">{m.guide}</small>}
      <div className="row" style={{ gap: 6 }}>{m.entries.length > 0 && <button type="button" className="btn plain small" aria-expanded={hist} onClick={() => setHist(!hist)}>{tx("적은 기록")}</button>}
        <button type="button" className="btn plain small" disabled={busy} onClick={() => { if (!m.entries.length || confirm(tx("'{0}' 숫자와 기록을 지울까요?", [m.name]))) act(() => api(`/api/metrics/${m.id}`, "DELETE"), tx("지웠어요")); }}>{tx("안 볼래요")}</button></div>
      {hist && <table className="rdhist"><tbody>{[...m.entries].reverse().map((e) => <tr key={e.at}><td>{e.at}</td><td>{amount(e.value, m.unit)}</td></tr>)}</tbody></table>}
    </div>
  );
}
/** 작은 선 그래프: 적은 숫자(선)와 목표(점선). 점에 마우스를 올리면 날짜와 값이 보인다 */
function Spark({ m }: { m: Metric }) {
  const W = 240, H = 56, P = 7, vals = [...m.entries.map((e) => e.value), ...(m.target !== null ? [m.target] : [])];
  const lo = Math.min(...vals), hi = Math.max(...vals), t0 = Date.parse(m.entries[0].at), t1 = Date.parse(m.entries.at(-1)!.at);
  const x = (at: string) => P + ((Date.parse(at) - t0) / (t1 - t0 || 1)) * (W - 2 * P), y = (v: number) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P);
  return (
    <svg className="rdspark" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tx("{0} 변화", [m.name])}>
      {m.target !== null && <line x1={P} x2={W - P} y1={y(m.target)} y2={y(m.target)} className="goal" />}
      <polyline points={m.entries.map((e) => `${x(e.at)},${y(e.value)}`).join(" ")} />
      {m.entries.map((e, i) => <g key={e.at}><circle cx={x(e.at)} cy={y(e.value)} r={i === m.entries.length - 1 ? 4 : 2.5} /><circle cx={x(e.at)} cy={y(e.value)} r={11} className="hit"><title>{`${e.at}  ${amount(e.value, m.unit)}`}</title></circle></g>)}
    </svg>
  );
}
