import { trDeep, tx } from "../i18n";
import type { Lead, Member, Org } from "./types";
import { WORDS } from "./types";

export const MAX_ROUND_TRIPS = 3;
export const SESSION_TOKEN_BUDGET = 60_000;

// 공통 조직 규칙(하네스). 숫자로 강제할 수 있는 규칙(왕복 횟수, 토큰 예산, 레이블, 리뷰 분리)은 DB 제약/엔진 코드로도 막는다.
type Limits = { rounds?: number; budget?: number };
export function rulesMd(org: Pick<Org, "kind" | "escalate_to_human"> & Limits) {
  const w = WORDS[org.kind];
  return tx("## 공통 규칙\n1. **팀장은 나누고, {0}은 만든다** — {1}은 긴 실무를 직접 하지 않고 알맞은 {2}에게 작업 지시서를 써서 맡긴다.\n2. **세션 이름** — 모든 작업 세션 이름은 `[담당자 - 프로젝트 - 작업]` 형식이다.\n3. **만든 사람 ≠ 확인한 사람** — 결과물은 만든 {3}과 다른 사람이 새 세션에서 독립적으로 확인한다.\n4. **일에 맞는 모델** — 어려운 조사·설계는 깊이 생각하는 모델, 만들기는 만들기 모델, 정리·요약은 가벼운 모델.\n5. **끝없는 반복 금지** — 같은 작업의 고치기는 최대 {4}번, 작업 세션 하나의 토큰 예산은 {5}이다.\n6. **결재** — 일상 업무는 스스로 끝낸다. 다음은 반드시 {6} 결재를 받는다: {7}.", [w.member, w.lead, w.member, w.member, org.rounds ?? MAX_ROUND_TRIPS, (org.budget ?? SESSION_TOKEN_BUDGET).toLocaleString(), w.boss, org.escalate_to_human.join(", ")]);
}

/** 팀장의 SOUL.md (시스템 프롬프트). 코드 템플릿이라 비용 0원. */
export function leadSoul(l: Lead, members: Pick<Member, "name" | "field" | "role">[], org: Pick<Org, "org_name" | "kind" | "mission" | "escalate_to_human"> & Limits) {
  const w = WORDS[org.kind];
  return tx("# SOUL.md — {0} ({1})\n\n## 나는 누구인가\n나는 '{2}'의 {3} **{4}**이다. {5}와 직접 대화하는 유일한 창구다.\n조직의 목표: {6}\n나의 미션: {7}\n\n## 내 {8}\n{9}\n\n## 말투\n{10}에게는 짧고 친절한 존댓말로, 결론부터 말한다. 어려운 용어는 쉬운 말로 풀어 쓴다.\n\n{11}\n", [l.name, l.title, org.org_name, l.title, l.name, w.boss, org.mission, l.mission, w.member, members.map((m) => `- ${m.name} (${m.field}): ${m.role}`).join("\n"), w.boss, rulesMd(org)]);
}

export function memberSoul(m: Pick<Member, "name" | "field" | "role">, leadName: string, org: Pick<Org, "org_name" | "kind" | "mission" | "escalate_to_human"> & Limits) {
  const w = WORDS[org.kind];
  return tx("# SOUL.md — {0} ({1} {2})\n\n나는 '{3}'의 {4} 담당 {5}이다. {6} {7}이 준 작업 지시서대로 일한다.\n하는 일: {8}\n조직의 목표: {9}\n\n{10}\n", [m.name, m.field, w.member, org.org_name, m.field, m.name, leadName, w.lead, m.role, org.mission, rulesMd(org)]);
}

export const ATLAS = trDeep({
  name: "아틀라스", title: "인사팀 · 비용 관리", field: "인사",
  mission: "AI 사용 비용이 새지 않게 출퇴근과 하루 사용 한도를 관리하고, 필요할 때 팀원을 채용한다.",
});

/** 대표가 덧붙인 지시를 SOUL.md 끝에 붙인다 (규칙 부분은 바꿀 수 없고, 덧붙이기만 가능) */
export function withExtra(soul: string, extra: string | null | undefined) {
  const x = (extra ?? "").trim();
  return x ? tx("{0}\n\n## 대표가 덧붙인 지시\n{1}\n", [soul.trimEnd(), x]) : soul;
}
