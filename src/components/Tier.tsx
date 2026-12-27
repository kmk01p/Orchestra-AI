"use client";
import { useEffect, useState } from "react";
import { trDeep, tx } from "@/lib/i18n";
import { REVIEWER_RE, type Tier } from "@/lib/org/types";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { api, Tip } from "./ui";

/** AI 종류 세 가지. 이름만으로는 어려워서 '어떤 일에 쓰는지'를 늘 함께 보여 준다 (일이 흘러가는 순서대로) */
export const TIER_INFO: { v: Tier; icon: IconName; label: string; job: string; ex: string; cost: string }[] = trDeep([
  { v: "reasoning" as Tier, icon: "search" as IconName, label: "깊이 생각", job: "조사하고 계획해요", ex: "시장 조사, 데이터 분석, 어려운 설계", cost: "느리지만 똑똑해요" },
  { v: "coding" as Tier, icon: "code" as IconName, label: "만들기", job: "결과물을 만들어요", ex: "코드, 긴 보고서, 꼼꼼한 검수", cost: "속도와 실력이 중간" },
  { v: "light" as Tier, icon: "bolt" as IconName, label: "가볍고 빠름", job: "짧게 쓰고 정리해요", ex: "홍보 문구, 답장, 요약", cost: "빠르고 무료 한도를 아껴요" },
]);
const infoOf = (v: string) => TIER_INFO.find((t) => t.v === v) ?? TIER_INFO[2];

/** 분야와 하는 일을 보고 알맞은 종류를 추천 */
export function suggestTier(field: string, role = ""): Tier {
  const t = `${field} ${role}`;
  if (/조사|리서치|연구|분석|데이터|전략|설계|강의|기획|research|analy|data|strateg|lectur|plan/i.test(field) || /조사|분석|설계/.test(role)) return "reasoning";
  if (REVIEWER_RE.test(t) || /개발|실습|코드|엔지니어|develop|engineer|code|lab/i.test(t)) return "coding";
  return "light";
}

export function TierBadge({ tier }: { tier: string }) {
  const t = infoOf(tier);
  return <span className={`tierbadge t-${t.v}`}><Icon name={t.icon} size={13} />{t.label}</span>;
}

/** 세 가지 중 하나 고르기. 고른 것이 무슨 일에 좋은지 바로 아래에 보인다 */
export function TierPicker({ value, onChange, field = "", role = "" }: { value: string; onChange: (t: Tier) => void; field?: string; role?: string }) {
  const best = field || role ? suggestTier(field, role) : null;
  const cur = infoOf(value);
  return (
    <div className="tierpick">
      <div className="tierseg" role="radiogroup" aria-label={tx("AI 종류")}>
        {TIER_INFO.map((t) => (
          <button type="button" key={t.v} role="radio" aria-checked={value === t.v} className={`t-${t.v} ${value === t.v ? "on" : ""}`} onClick={() => onChange(t.v)}>
            <span><Icon name={t.icon} size={15} /><b>{t.label}</b></span>
          </button>
        ))}
      </div>
      <small className="muted fl">{cur.job}<Tip>{tx("{0} 같은 일에 좋아요 · {1}", [cur.ex, cur.cost])}</Tip>
        {best && best !== value && <button type="button" className="linkbtn" onClick={() => onChange(best)}>{tx("이 분야에는 '{0}' 추천", [infoOf(best).label])}</button>}</small>
    </div>
  );
}

/** 세 종류가 어떻게 이어지는지 + 누가 어디에 있는지 + 실제로 어떤 AI가 맡는지 */
export function TierMap({ people }: { people: { name: string; field: string; tier: string; avatar: number }[] }) {
  const [models, setModels] = useState<Record<string, string[]>>({});
  useEffect(() => {
    api<{ connections: { enabled: boolean; name: string; models: Record<string, string[]>; provider: string }[] }>("/api/ai").then((r) => {
      const on = r.connections.filter((c) => c.enabled);
      setModels(Object.fromEntries(TIER_INFO.map((t) => [t.v, on.map((c) => (c.provider === "anthropic" ? "Claude" : (c.models?.[t.v]?.[0] ?? "").split("/").pop()!)).filter(Boolean)])));
    }).catch(() => {});
  }, []);
  return (
    <div className="tiermap">
      {TIER_INFO.map((t, i) => {
        const who = people.filter((p) => p.tier === t.v);
        return (
          <div key={t.v} className={`tiercol t-${t.v}`}>
            <span className="tstepno">{i + 1}</span>
            <b><Icon name={t.icon} size={16} />{t.label}</b>
            <span>{t.job}</span>
            <small className="muted">{tx("예: {0}", [t.ex])}</small>
            <div className="tierwho">{who.length ? who.map((p, k) => <span key={k}><Avatar n={p.avatar} />{p.name || "?"}<small>{p.field}</small></span>) : <small className="muted">{tx("아직 없어요")}</small>}</div>
            {!!models[t.v]?.length && <small className="tiermodel" title={models[t.v].join(" → ")}>{tx("맡는 AI: {0}", [models[t.v].slice(0, 2).join(" → ")])}</small>}
          </div>
        );
      })}
      <p className="muted fl">{tx("큰 일은 나눠서 이어 해요")}<Tip>{tx("큰 일은 팀장이 ① 조사·계획 → ② 만들기 → ③ 정리 순서로 나눠, 앞사람의 결과물을 다음 사람에게 넘겨요. 한 AI가 무료 한도에 걸리면 다른 AI가 이어받아요.")}</Tip></p>
    </div>
  );
}
