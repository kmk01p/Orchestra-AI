"use client";
import { tx } from "@/lib/i18n";
import type { AskExtra, SuggestionRow } from "@/lib/guide-text";
import type { CheckRow, MetricRow, RoadStage } from "@/lib/road";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../Icon";
import { api } from "../ui";

export type Metric = MetricRow & { state: "none" | "ok" | "hit" | "behind"; expect: number | null; stale: boolean };
export type Suggestions = { items: SuggestionRow[]; stages: RoadStage[]; checks: CheckRow[]; due: CheckRow[]; metrics: Metric[]; today: string; know: string[]; sources: { title: string; url: string }[]; auto: boolean; pending: boolean };

/** 팀장이 제안한 할 일 목록 (stamp가 바뀌거나 찾는 중이면 다시 읽는다) */
export function useSuggestions(stamp: string) {
  const [data, setData] = useState<Suggestions | null>(null);
  const load = useCallback(() => api<Suggestions>("/api/suggestions").then(setData).catch(() => {}), []);
  const waiting = !!data && (data.pending || data.items.some((s) => s.state === "doing"));
  useEffect(() => { load(); }, [load, stamp]);
  useEffect(() => { const t = setInterval(load, waiting ? 3000 : 15000); return () => clearInterval(t); }, [load, waiting]);
  return { data, load };
}

const start = (id: string, text?: string) => api(`/api/suggestions/${id}`, "POST", text ? { text } : {});

/** 여러 가지를 한꺼번에 맡기기 */
export const startAll = (ids: string[]) => api("/api/suggestions", "POST", { start: ids });

/** 할 일 하나: 왜 하는지, 어떤 부탁인지 펼쳐 보고, 바로 또는 고쳐서 맡긴다 */
export function Step({ s, n, open, onOpen, onChanged, toast }: { s: SuggestionRow; n: number; open: boolean; onOpen: () => void; onChanged: () => void; toast: (m: string) => void }) {
  const [text, setText] = useState(s.request), [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast(ok); onChanged(); } catch (e) { toast((e as Error).message); } setBusy(false); };
  return (
    <div className={`sgstep ${s.state} ${open ? "open" : ""}`}>
      <button type="button" className="sghead" aria-expanded={open} onClick={onOpen}>
        <i>{s.state === "done" ? <Icon name="check" size={13} /> : n}</i>
        <span><b>{s.title}</b>{s.why && <small>{s.why}</small>}</span>
        {s.state === "doing" ? <span className="pill acc">{tx("하는 중")}</span> : s.state === "done" ? <span className="pill ok">{tx("끝남")}</span> : <Icon name="chevron" size={16} />}
      </button>
      {open && (
        <div className="sgbody">
          <textarea className="input" rows={Math.min(9, text.split("\n").length + 2)} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} aria-label={tx("맡길 내용")} readOnly={s.state === "doing"} />
          {s.state !== "doing" && <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn yellow small" disabled={busy || !text.trim()} onClick={() => act(() => start(s.id, text.trim() === s.request ? undefined : text.trim()), tx("맡겼어요. 팀장이 바로 시작해요."))}><Icon name="play" size={14} />{s.state === "done" ? tx("다시 맡기기") : tx("이대로 맡기기")}</button>
            {s.state === "open" && <button type="button" className="btn plain small" disabled={busy} onClick={() => act(() => api(`/api/suggestions/${s.id}`, "DELETE"), tx("목록에서 뺐어요"))}>{tx("필요 없어요")}</button>}
            <small className="muted">{tx("내용은 고쳐 써도 돼요")}</small>
          </div>}
        </div>
      )}
    </div>
  );
}

/** 할 일 순서표: 대화 안과 옆 칸에서 같이 쓴다. 지금 단계의 일만 보여 주고 전체는 로드맵 탭에서 본다. only가 있으면 그것만(이번 주 할 일은 여러 개) */
export function StepsCard({ data, reload, toast, only, compact, onRoad }: { onRoad?: () => void; data: Suggestions; reload: () => void; toast: (m: string) => void; only?: string[]; compact?: boolean }) {
  const next = data.items.find((s) => s.state === "open");
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false), [know, setKnow] = useState(false);
  const cur = open === undefined ? (compact ? null : (only ? (only.length === 1 ? only[0] : null) : next?.id ?? null)) : open;
  const done = data.items.filter((s) => s.state === "done").length;
  const now = data.stages.find((s) => s.now), here = data.items.filter((s) => !now || s.phase === now.name);
  const list = only ? data.items.filter((s) => only.includes(s.id)) : compact ? data.items.filter((s) => s.state !== "done").slice(0, 3) : here;
  const ready = only ? list.filter((s) => s.state === "open") : [];
  if ((!data.items.length && !data.pending) || (only && !list.length)) return null;
  return (
    <div className={`tcard sgcard ${compact ? "compact" : ""}`}>
      {!only && <div className="tchead"><Icon name="map" size={16} /><b>{now ? tx("지금 단계: {0}", [now.name]) : tx("할 일 순서")}</b><span className="spacer" /><span className="muted">{tx("{0}/{1} 끝남", [done, data.items.length])}</span></div>}
      {!only && data.items.length > 0 && <div className="progress thin"><i style={{ width: `${(done / data.items.length) * 100}%` }} /></div>}
      {data.pending && <p className="muted small sgwait"><span className="spin" aria-hidden />{tx("팀장이 살펴보고 할 일을 정리하는 중이에요…")}</p>}
      {list.map((s, i) => <Step key={s.id} s={s} n={only ? i + 1 : data.items.indexOf(s) + 1} open={cur === s.id} onOpen={() => setOpen(cur === s.id ? null : s.id)} onChanged={reload} toast={toast} />)}
      {ready.length > 1 && <button type="button" className="btn yellow" disabled={busy} onClick={async () => { setBusy(true); try { await startAll(ready.map((s) => s.id)); toast(tx("맡겼어요. 팀장이 바로 시작해요.")); reload(); } catch (e) { toast((e as Error).message); } setBusy(false); }}><Icon name="play" size={15} />{tx("{0}가지 모두 시작하기", [ready.length])}</button>}
      {!only && <div className="row" style={{ gap: 6 }}>
        {onRoad && <button type="button" className="btn ghost small" onClick={onRoad}><Icon name="map" size={15} />{tx("로드맵 전체 보기")}</button>}
        {data.know.length > 0 && <button type="button" className="btn plain small" aria-expanded={know} onClick={() => setKnow(!know)}><Icon name="help" size={15} />{tx("꼭 알아 둘 것")}</button>}
      </div>}
      {know && !only && <Know data={data} />}
    </div>
  );
}
/** 이 분야에서 꼭 알아 둘 것과 찾아본 곳 */
export function Know({ data }: { data: Suggestions }) {
  return (
    <div className="sgknow"><ul>{data.know.map((k) => <li key={k}>{k}</li>)}</ul>
        {data.sources.length > 0 && <small className="muted">{tx("찾아본 곳:")} {data.sources.map((s, i) => <span key={s.url}>{i > 0 && ", "}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a></span>)}</small>}
        <small className="muted">{tx("법과 제도는 바뀔 수 있으니 중요한 결정 전에는 담당 기관에서 한 번 더 확인하세요.")}</small></div>
  );
}

/** 팀장이 되물은 질문: 보기를 누르거나 직접 써서 답한다. 모르면 추천대로 시작 */
export function AskCard({ ask, done, onSend }: { ask: AskExtra; done: boolean; onSend: (text: string) => Promise<void> }) {
  const [a, setA] = useState<Record<number, string>>({}), [busy, setBusy] = useState(false);
  if (done) return null;
  const auto = (i: number) => { const q = ask.questions[i]; return q.pick >= 0 && q.c[q.pick] ? tx("추천대로: {0}", [q.c[q.pick]]) : tx("알아서 정해 주세요"); };
  const go = async (skip: boolean) => { setBusy(true); try { await onSend(ask.questions.map((q, i) => `- ${q.q}\n  → ${(!skip && a[i]?.trim()) || auto(i)}`).join("\n")); } finally { setBusy(false); } };
  const n = ask.questions.filter((_, i) => a[i]?.trim()).length;
  return (
    <div className="tcard askcard">
      {ask.questions.map((q, i) => (
        <div key={q.q} className="askq">
          <b>{i + 1}. {q.q}</b>{q.why && <small className="muted">{q.why}</small>}
          <div className="chips">{q.c.map((c, k) => <button type="button" key={c} aria-pressed={a[i] === c} className={`chip ${a[i] === c ? "on" : ""}`} onClick={() => setA({ ...a, [i]: a[i] === c ? "" : c })}>{c}{k === q.pick && <span className="rec">{tx("추천")}</span>}</button>)}</div>
          <input className="input" value={q.c.includes(a[i] ?? "") ? "" : a[i] ?? ""} maxLength={500} onChange={(e) => setA({ ...a, [i]: e.target.value })} placeholder={tx("직접 쓰기 (선택)")} aria-label={q.q} />
        </div>
      ))}
      <div className="row" style={{ gap: 6 }}>
        <button type="button" className="btn yellow small" disabled={busy || !n} onClick={() => go(false)}>{tx("이대로 시작")}</button>
        <button type="button" className="btn ghost small" disabled={busy} onClick={() => go(true)}>{tx("잘 모르겠어요, 추천대로 시작")}</button>
      </div>
    </div>
  );
}
