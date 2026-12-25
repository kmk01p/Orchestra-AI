import { tx } from "./i18n";
import type { Guide, SuggestionRow } from "./guide-text";
import { bookFor } from "./org/playbooks";
import { PHASES, ROAD } from "./org/road-default";
import type { Kind } from "./org/types";
import type { BookCheckItem, BookMetric, Stage } from "./org/books";

/** 로드맵 계산: 서버와 체험판이 같이 쓴다 (DB 없음) */
export type CheckRow = { id: string; title: string; why: string; stage: string; must: boolean; where_to: string; url: string; state: "open" | "done" | "na" };
export type MetricRow = { id: string; name: string; unit: string; better: "up" | "down"; every: "week" | "month"; target: number | null; due: string | null; guide: string; low: string; entries: { at: string; value: number }[] };
export type RoadStage = Stage & { total: number; done: number; now: boolean; passed: boolean };

/** 분야에 맞는 점검 항목과 목표 숫자. 조사 자료가 있으면 그것, 없으면 종류별 기본 */
export function bookRoad(kind: Kind, goal: string): { stages: Stage[]; checks: BookCheckItem[]; metrics: BookMetric[] } {
  const b = bookFor(goal, kind), r = ROAD[kind], names = [...PHASES];
  const base = names.map((name, i) => ({ name, done_when: r.done[i] }));
  return { stages: b?.stages?.length ? b.stages : base,
    checks: b?.checks?.length ? b.checks : [...r.checks].map((c) => ({ title: c.title, why: c.why, must: c.must, where_to: c.where_to, stage: names[c.stage], url: "" })),
    metrics: b?.metrics?.length ? b.metrics : [...r.metrics].map((m) => ({ ...m })) };
}

/** 단계마다 몇 가지를 끝냈는지와 지금 있는 단계 (끝나지 않은 일이 있는 첫 단계) */
export function roadStages(g: Guide | null, items: SuggestionRow[], base: Stage[]): RoadStage[] {
  const known = g?.stages?.length ? g.stages : base;
  const names = [...new Set([...known.map((s) => s.name), ...items.map((s) => s.phase).filter(Boolean)])];
  const list = names.map((name) => { const own = items.filter((s) => s.phase === name); return { name, done_when: known.find((s) => s.name === name)?.done_when ?? "", total: own.length, done: own.filter((s) => s.state === "done").length }; })
    .filter((s) => s.total > 0 || known.some((k) => k.name === s.name));
  let at = list.findIndex((s) => s.done < s.total);
  if (at < 0) at = list.length - 1;
  return list.map((s, i) => ({ ...s, now: i === at, passed: i < at }));
}
/** 지금 단계까지 챙겼어야 하는데 아직인 것 (꼭 필요한 것 먼저). 없으면 곧 필요한 것 */
export function dueChecks(checks: CheckRow[], stages: RoadStage[]): CheckRow[] {
  const at = stages.findIndex((s) => s.now), open = checks.filter((c) => c.state === "open"), ok = new Set(stages.slice(0, at + 1).map((s) => s.name));
  const now = open.filter((c) => ok.has(c.stage) || !stages.some((s) => s.name === c.stage));
  if (now.length) return now.sort((a, b) => Number(b.must) - Number(a.must));
  // 지금 단계에 없으면, 곧 필요한 것을 미리 (앞으로 올 단계 중 꼭 필요한 것이 있는 첫 단계)
  const soon = stages.slice(at + 1).find((s) => open.some((c) => c.must && c.stage === s.name));
  return at < 0 || !soon ? [] : open.filter((c) => c.must && c.stage === soon.name);
}

const DAY = 86_400_000, day = (s: string) => Date.parse(`${s}T00:00:00Z`);
/**
 * 목표 숫자가 잘 가고 있는지.
 *  날짜가 있으면: 처음 적은 값에서 목표까지 곧게 갔을 때 오늘 있어야 할 자리와 비교한다 (10%까지는 봐준다)
 *  날짜가 없으면: 목표에 못 미치는데 최근 두 번 연속 나빠졌거나 그대로일 때 뒤처진 것으로 본다
 */
export function metricState(m: MetricRow, today: string): { state: "none" | "ok" | "hit" | "behind"; expect: number | null; stale: boolean } {
  const e = m.entries, last = e.at(-1);
  const stale = m.target !== null && (!last || day(today) - day(last.at) > (m.every === "week" ? 8 : 35) * DAY);
  if (m.target === null || !last) return { state: "none", expect: null, stale };
  const up = m.better === "up", good = (v: number, want: number) => (up ? v >= want : v <= want);
  // '작을수록 좋은' 숫자(쓴 돈)는 한도다: 넘으면 바로 알린다
  if (!up && e.length < 2) return { state: good(last.value, m.target) ? "ok" : "behind", expect: m.target, stale };
  if (good(last.value, m.target)) return { state: "hit", expect: null, stale };
  const first = e[0];
  if (m.due) {
    const span = day(m.due) - day(first.at), went = Math.min(1, Math.max(0, span <= 0 ? 1 : (day(last.at) - day(first.at)) / span));
    const expect = first.value + (m.target - first.value) * went, slack = Math.abs(m.target - first.value) * 0.1;
    return { state: went > 0 && !good(last.value, up ? expect - slack : expect + slack) ? "behind" : "ok", expect: Math.round(expect * 10) / 10, stale };
  }
  const [a, b] = [e.at(-3), e.at(-2)];
  return { state: a && b && !(up ? last.value > b.value : last.value < b.value) && !(up ? b.value > a.value : b.value < a.value) ? "behind" : "ok", expect: null, stale };
}
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
export const amount = (n: number, unit: string) => `${fmt(n)}${/^[%가-힣]/.test(unit) ? "" : " "}${unit}`.trim();
/** 뒤처진 숫자를 끌어올리는 할 일 */
export const metricStep = (m: MetricRow) => ({ title: tx("'{0}' 목표 따라잡기", [m.name]), why: tx("지금 {0}, 목표는 {1}이에요. {2}", [amount(m.entries.at(-1)?.value ?? 0, m.unit), amount(m.target ?? 0, m.unit), m.guide]).trim(),
  request: `${m.low || tx("'{0}' 숫자가 목표에 못 미쳐. 원인을 나눠서 찾고 이번 주에 할 일 3가지를 표로 정리해 줘.", [m.name])}\n- ${tx("지금까지 적은 숫자: {0}", [m.entries.slice(-6).map((x) => `${x.at} ${amount(x.value, m.unit)}`).join(", ")])}\n- ${tx("목표: {0}{1}", [amount(m.target ?? 0, m.unit), m.due ? ` (${m.due})` : ""])}` });
/** 점검 항목을 팀에게 맡길 때의 부탁 글 */
export const checkAsk = (c: CheckRow) => `${tx("'{0}'을(를) 빠뜨리지 않게 준비를 도와줘.", [c.title])}\n${c.why ? `- ${tx("왜 필요한지: {0}", [c.why])}\n` : ""}${c.where_to ? `- ${tx("확인할 곳: {0}", [c.where_to])}\n` : ""}- ${tx("우리에게 해당하는지, 준비물, 순서, 걸리는 시간과 비용을 표로 정리하고 바로 쓸 초안이나 질문지를 만들어 줘")}\n- ${tx("확실하지 않은 것은 '확인 필요'라고 적고 물어볼 곳을 알려 줘")}`;

/** 이번 주 할 일 고르기 (AI 없이): 뒤처진 숫자 → 지금 단계의 다음 일, 최대 3개 */
export const weekPick = (items: SuggestionRow[], first: string[] = []) => { const open = items.filter((s) => s.state === "open"); return [...open.filter((s) => first.includes(s.id)), ...open.filter((s) => !first.includes(s.id))].slice(0, 3); };
export function weekText(stages: RoadStage[], picks: SuggestionRow[], due: CheckRow[], where = ""): string {
  const now = stages.find((s) => s.now);
  return [where || (now ? tx("지금은 '{0}' 단계예요. {1}가지 중 {2}가지를 끝냈어요.", [now.name, now.total, now.done]) + (now.done_when ? ` ${tx("이 단계의 끝: {0}", [now.done_when])}` : "") : ""),
    picks.length ? `${tx("이번 주에는 이걸 하세요")}\n${picks.map((s, i) => `${i + 1}. ${s.title}${s.why ? `: ${s.why}` : ""}`).join("\n")}` : tx("순서표의 일을 모두 끝냈어요. [새로 제안받기]를 누르면 다음 단계를 찾아볼게요."),
    checkLines(due)].filter(Boolean).join("\n\n");
}
export const checkLines = (due: CheckRow[]) => (due.length ? `${tx("빠뜨리면 안 되는 것")}\n${due.slice(0, 3).map((c) => `- ${c.title}${c.why ? `: ${c.why}` : ""}`).join("\n")}` : "");
