"use client";
import { useState } from "react";
import { trDeep, tx } from "@/lib/i18n";
import { APPROVAL_KINDS, type Rules } from "@/lib/org/rules";
import { josa } from "@/lib/ko";
import { MAX_MINUTES, MIN_TASK_MINUTES, minutesText } from "@/lib/minutes";
import { Icon } from "./Icon";
import { Tip } from "./Tip";
import { APPROVAL_LABEL } from "./office/types";

export const BUDGETS = trDeep([{ v: 30_000, label: "적게" }, { v: 60_000, label: "보통" }, { v: 120_000, label: "넉넉히" }]);

/** 시간 고르기: 자주 쓰는 값은 누르고, 나머지는 직접 입력한다. extra는 '제한 없음'처럼 시간이 아닌 선택지 */
export function MinutesPick({ value, options, extra, min, onChange }: { value: number | null; options: number[]; extra: [number | null, string][]; min: number; onChange: (v: number | null) => void }) {
  const known = options.includes(value ?? -1) || extra.some(([v]) => v === value);
  const [open, setOpen] = useState(false), [n, setN] = useState(""), [unit, setUnit] = useState(60);
  const m = Math.round(Number(n) * unit), ok = Number.isFinite(m) && m >= min && m <= MAX_MINUTES;
  const start = () => { const v = known ? null : value; setUnit(v && v % 30 ? 1 : 60); setN(v ? String(v % 30 ? v : v / 60) : ""); setOpen(true); };
  // 설정 창의 <form> 안에서도 쓰이므로 여기에 form을 또 두지 않는다
  const apply = () => { if (ok) { onChange(m); setOpen(false); } };
  return (
    <>
      <div className="chips">
        {extra.map(([v, t]) => <button type="button" key={t} aria-pressed={value === v} className={`chip ${value === v ? "on" : ""}`} onClick={() => { setOpen(false); onChange(v); }}>{t}</button>)}
        {options.map((v) => <button type="button" key={v} aria-pressed={value === v} className={`chip ${value === v ? "on" : ""}`} onClick={() => { setOpen(false); onChange(v); }}>{minutesText(v)}</button>)}
        <button type="button" aria-expanded={open} className={`chip ${known ? "" : "on"}`} onClick={() => (open ? setOpen(false) : start())}>{known ? tx("직접 입력") : tx("직접 입력: {0}", [minutesText(value ?? 0)])}</button>
      </div>
      {open && (
        <div className="durcustom">
          <input className="input" type="number" inputMode="decimal" min={0} step="any" autoFocus value={n} aria-label={tx("시간 숫자")} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); apply(); } }} />
          <select className="select" value={unit} aria-label={tx("단위")} onChange={(e) => setUnit(Number(e.target.value))}><option value={60}>{tx("시간")}</option><option value={1}>{tx("분")}</option></select>
          <button type="button" className="btn small" disabled={!ok} onClick={apply}>{tx("정하기")}</button>
          <small className={n && !ok ? "error" : "muted"} style={{ margin: 0 }}>{tx("{0}~{1}", [minutesText(min), minutesText(MAX_MINUTES)])}</small>
        </div>
      )}
    </>
  );
}

/** 글 목록 고치기: 눌러서 바꾸고, ×로 빼고, 아래 칸에서 더한다 */
export function EditList({ items, onChange, placeholder, max = 8, len = 40, tone = "" }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; max?: number; len?: number; tone?: string }) {
  const [t, setT] = useState("");
  const add = () => { const v = t.trim(); if (!v) return; if (!items.includes(v)) onChange([...items, v]); setT(""); };
  return (
    <div className="editlist">
      {items.map((x, i) => (
        <div key={`${i}-${x}`} className={`elrow ${tone}`}>
          <input className="input" defaultValue={x} maxLength={len} aria-label={tx("{0}번째 줄", [i + 1])} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } }}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== x) onChange(v ? items.map((y, k) => (k === i ? v : y)) : items.filter((_, k) => k !== i)); }} />
          <button type="button" className="iconbtn" aria-label={tx("{0} 빼기", [x])} onClick={() => onChange(items.filter((_, k) => k !== i))}><Icon name="close" size={15} /></button>
        </div>
      ))}
      {items.length < max && (
        <div className="elrow">
          <input className="input" value={t} maxLength={len} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
          <button type="button" className="btn ghost small" disabled={!t.trim()} onClick={add}><Icon name="plus" size={14} />{tx("추가")}</button>
        </div>
      )}
    </div>
  );
}
export const CustomRules = ({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) =>
  <EditList items={value} onChange={onChange} max={10} len={200} placeholder={tx("예: 고객에게 보내는 글은 항상 존댓말로 써요")} />;

/** 확정 화면: 자동으로 지켜지는 규칙을 그 자리에서 고친다 */
export function RulesEditor({ rules: r, onChange, words }: { rules: Rules; onChange: (r: Rules) => void; words: { boss: string; lead: string; member: string } }) {
  const pick = <T,>(cur: T, list: [T, string][], set: (v: T) => void) =>
    <div className="chips">{list.map(([v, label]) => <button type="button" key={String(v)} aria-pressed={cur === v} className={`chip ${cur === v ? "on" : ""}`} onClick={() => set(v)}>{label}</button>)}</div>;
  return (
    <div className="card rulesedit">
      <div className="fl"><b>{tx("자동으로 지켜지는 규칙")}</b><Tip>{tx("눌러서 바꿀 수 있어요. 나중에 더 보기 › 비용·안전에서도 고쳐요.")}</Tip></div>
      <div className="ruleline"><span>{tx("검수에서 떨어지면 몇 번까지 다시 고칠까요?")}</span>{pick(r.max_round_trips, [1, 2, 3, 5].map((n) => [n, tx("{0}번", [n])]), (v) => onChange({ ...r, max_round_trips: v }))}</div>
      <div className="ruleline"><span>{tx("작업 하나에 AI를 얼마나 쓸까요?")}</span>{pick(r.session_token_budget, BUDGETS.map((x) => [x.v, x.label]), (v) => onChange({ ...r, session_token_budget: v }))}</div>
      <div className="ruleline"><span>{tx("일이 없는 {0}은 언제 퇴근할까요?", [words.member])}</span><MinutesPick value={r.auto_offduty_minutes} options={[20, 60, 240]} extra={[[null, tx("안 해요")]]} min={5} onChange={(v) => onChange({ ...r, auto_offduty_minutes: v })} /></div>
      <div className="ruleline"><span>{tx("작업 하나를 몇 시간까지 할까요?")}</span><MinutesPick value={r.task_minutes} options={[60, 240, 480]} extra={[[null, tx("제한 없음")]]} min={MIN_TASK_MINUTES} onChange={(v) => onChange({ ...r, task_minutes: v })} /></div>
      <div className="ruleline"><span>{tx("하루에 AI를 몇 번까지 부를까요?")}</span>{pick<number | null>(r.daily_call_cap, [[100, tx("{0}번", [100])], [300, tx("{0}번", [300])], [1000, tx("{0}번", [1000])], [null, tx("제한 없음")]], (v) => onChange({ ...r, daily_call_cap: v }))}</div>
      <div className="ruleline"><span>{tx("꼭 {0}님 결재를 받을 일", [words.boss])}</span>
        <div className="chips">{APPROVAL_KINDS.map((k) => { const on = r.approval_kinds.includes(k);
          return <button type="button" key={k} aria-pressed={on} className={`chip ${on ? "on" : ""}`} onClick={() => onChange({ ...r, approval_kinds: on ? r.approval_kinds.filter((x) => x !== k) : [...r.approval_kinds, k] })}>{on && <Icon name="check" size={13} />}{APPROVAL_LABEL[k]}</button>; })}</div></div>
      <div className="ruleline col"><span>{tx("우리 팀만의 규칙 (한 줄씩)")}</span><CustomRules value={r.custom_rules} onChange={(custom_rules) => onChange({ ...r, custom_rules })} /></div>
      <div className="fixedrules"><Icon name="shield" size={16} /><small className="fl">{tx("늘 지키는 안전 규칙 3가지")}<Tip>{tx("안전을 위해 바꿀 수 없어요: 만든 사람과 확인하는 사람은 항상 달라요. {0} 직접 만들지 않고 나눠 맡겨요. 팀원 내보내기는 늘 결재를 받아요.", [josa(words.lead, "은/는")])}</Tip></small></div>
    </div>
  );
}
