import { areasOf } from "./areas";
import { bookFor } from "./playbooks";
import { PRESETS } from "./presets";
import { REVIEWER_RE, type Kind, type Member, type Org } from "./types";

const MAX = 8;
/**
 * 표준 팀 (AI 호출 없음). 고른 범위를 빠짐없이 맡을 팀원으로 채운다
 * - 목표가 길잡이에 있는 분야면 그 분야의 팀을 바탕으로, 비어 있는 범위를 맡을 사람을 더한다
 * - 범위도 분야도 없으면 종류별 표준 팀 그대로
 */
export function presetFor(kind: Kind, goal = "", scope?: string[]): Org {
  const org = structuredClone(PRESETS[kind]);
  const book = bookFor(goal, kind)?.team, areas = areasOf(kind, scope);
  if (!book && !scope?.length) return org;
  const all = !scope?.length || scope.length >= areasOf(kind).length;
  const team: Omit<Member, "name">[] = book && all ? [...book].map((m) => ({ field: m.field, role: m.role, model_tier: m.model_tier })) : [];
  for (const a of areas) if (!team.some((m) => m.field === a.field)) team.push({ field: a.field, role: a.role, model_tier: a.tier });
  // 만든 사람과 확인하는 사람은 달라야 한다: 검수 담당은 꼭 한 명
  const isRev = (m: { field: string; role: string }) => REVIEWER_RE.test(`${m.field} ${m.role}`);
  const reviewer = team.find((m) => isRev(m)) ?? org.members.find(isRev)!;
  const makers = team.filter((m) => m !== reviewer).slice(0, MAX - 1);
  if (makers.length < 2) makers.push(...org.members.filter((m) => !isRev(m) && !makers.some((x) => x.field === m.field)).slice(0, 2 - makers.length));
  const names = [...new Set(Object.values(PRESETS).flatMap((p) => p.members.map((m) => m.name)))].filter((n) => n !== org.lead.name);
  org.members = [...makers, reviewer].map((m, i) => ({ name: names[i], field: m.field, role: m.role, model_tier: m.model_tier }));
  return org;
}
