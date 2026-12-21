"use client";
import { useState } from "react";
import { trDeep, tx } from "@/lib/i18n";
import { APPROVAL_KINDS, type Rules } from "@/lib/org/rules";
import { josa } from "@/lib/ko";
import { Icon } from "./Icon";
import { APPROVAL_LABEL } from "./office/types";

export const BUDGETS = trDeep([{ v: 30_000, label: "적게" }, { v: 60_000, label: "보통" }, { v: 120_000, label: "넉넉히" }]);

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
      <div><b>{tx("자동으로 지켜지는 규칙")}</b> <small className="muted">{tx("눌러서 바꿀 수 있어요. 나중에 더 보기 › 비용·안전에서도 고쳐요.")}</small></div>
      <div className="ruleline"><span>{tx("검수에서 떨어지면 몇 번까지 다시 고칠까요?")}</span>{pick(r.max_round_trips, [1, 2, 3, 5].map((n) => [n, tx("{0}번", [n])]), (v) => onChange({ ...r, max_round_trips: v }))}</div>
      <div className="ruleline"><span>{tx("작업 하나에 AI를 얼마나 쓸까요?")}</span>{pick(r.session_token_budget, BUDGETS.map((x) => [x.v, x.label]), (v) => onChange({ ...r, session_token_budget: v }))}</div>
      <div className="ruleline"><span>{tx("일이 없는 {0}은 언제 퇴근할까요?", [words.member])}</span>{pick<number | null>(r.auto_offduty_minutes, [[10, tx("{0}분 뒤", [10])], [20, tx("{0}분 뒤", [20])], [60, tx("{0}분 뒤", [60])], [null, tx("안 해요")]], (v) => onChange({ ...r, auto_offduty_minutes: v }))}</div>
      <div className="ruleline"><span>{tx("하루에 AI를 몇 번까지 부를까요?")}</span>{pick<number | null>(r.daily_call_cap, [[100, tx("{0}번", [100])], [300, tx("{0}번", [300])], [1000, tx("{0}번", [1000])], [null, tx("제한 없음")]], (v) => onChange({ ...r, daily_call_cap: v }))}</div>
      <div className="ruleline"><span>{tx("꼭 {0}님 결재를 받을 일", [words.boss])}</span>
        <div className="chips">{APPROVAL_KINDS.map((k) => { const on = r.approval_kinds.includes(k);
          return <button type="button" key={k} aria-pressed={on} className={`chip ${on ? "on" : ""}`} onClick={() => onChange({ ...r, approval_kinds: on ? r.approval_kinds.filter((x) => x !== k) : [...r.approval_kinds, k] })}>{on && <Icon name="check" size={13} />}{APPROVAL_LABEL[k]}</button>; })}</div></div>
      <div className="ruleline col"><span>{tx("우리 팀만의 규칙 (한 줄씩)")}</span><CustomRules value={r.custom_rules} onChange={(custom_rules) => onChange({ ...r, custom_rules })} /></div>
      <div className="fixedrules"><Icon name="shield" size={16} /><small>{tx("안전을 위해 바꿀 수 없어요: 만든 사람과 확인하는 사람은 항상 달라요. {0} 직접 만들지 않고 나눠 맡겨요. 팀원 내보내기는 늘 결재를 받아요.", [josa(words.lead, "은/는")])}</small></div>
    </div>
  );
}
