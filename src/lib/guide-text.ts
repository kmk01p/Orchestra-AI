import { tx } from "./i18n";
import { areasOf } from "./org/areas";
import { KINDS } from "./org/kinds";
import { bookFor, type BookQ, type BookStep } from "./org/playbooks";
import type { Kind } from "./org/types";
import { MOCK_Q } from "./atlas/mockQuestions";

/** 길잡이 (tenants.guide): 분야를 먼저 살펴본 결과. 서버와 체험판이 같이 쓴다 */
export type Guide = {
  by: "ai" | "book"; summary: string; know: string[]; asks: BookQ[]; queries?: string[];
  /** 프로젝트를 만들 때 고른 분야와 맡길 범위 (org/areas.ts 의 id) */
  field?: string; scope?: string[];
  /** 처음 만들 때 대표가 답한 것 */
  answers?: string; sources?: { title: string; url: string }[];
  /** 처음부터 끝까지의 단계 (로드맵) */
  stages?: { name: string; done_when: string }[]; week_at?: string;
  /** 팀장이 알아서 하는 점검: 마지막 점검 때와 그때까지 끝낸 일 수. auto가 false면 스스로 점검하지 않는다 */
  auto?: boolean; checked_at?: string; checked_done?: number;
};
export type Step = BookStep;
export type SuggestionRow = Step & { id: string; state: "open" | "doing" | "done"; task_id: string | null };

/** 단계 이름이 흩어져 있어도 같은 단계끼리 모은다 (처음 나온 순서대로) */
export function byPhase<T extends { phase: string }>(steps: T[]) {
  const usual = [tx("준비"), tx("만들기"), tx("시작"), tx("키우기")];
  const order = [...usual, ...steps.map((s) => s.phase)].filter((p, i, a) => a.indexOf(p) === i);
  return [...steps].sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase));
}

/** AI 없이도 쓰는 길잡이: 아는 분야면 그 분야, 아니면 종류별 질문 */
export function bookGuide(kind: Kind, goal: string): Guide {
  const b = bookFor(goal, kind), last = MOCK_Q[kind].at(-1)!;
  const plain = (q: { q: string; c: string[] }): BookQ => ({ q: tx(q.q), why: "", c: q.c.map((c) => tx(c)), pick: -1 });
  return b ? { by: "book", summary: b.summary, know: [...b.know], ...(b.stages?.length ? { stages: b.stages, sources: b.sources } : {}), asks: [...[...b.qs].map((q) => ({ q: q.q, why: q.why, c: [...q.c], pick: q.pick })), plain(last)] }
    : { by: "book", summary: "", know: [], asks: MOCK_Q[kind].map(plain) };
}
/** 할 일 순서: 분야 길잡이 + 고른 범위마다 첫 할 일 하나 (길잡이에 이미 있는 것은 빼고) */
export function bookSteps(kind: Kind, goal: string, scope?: string[]): Step[] {
  const b = bookFor(goal, kind), steps = b ? [...b.steps].map((s) => ({ phase: s.phase, title: s.title, why: s.why, request: s.request })) : [];
  if (scope?.length) {
    const covered = b ? [...b.covers] : [];
    const all = steps.map((s) => `${s.title} ${s.request}`).join("\n");
    const known = (label: string) => !!b?.stages && label.split(/[·,\s/]+/).filter((w) => w.length > 1).some((w) => all.includes(w));
    for (const a of areasOf(kind, scope)) if (!covered.includes(a.id) && !known(a.label)) steps.push({ phase: a.phase, title: a.title, why: a.why, request: a.request });
  }
  // 전문가 자료의 단계 순서가 있으면 그대로 두고, 더해진 일만 알맞은 단계에 끼운다
  if (b?.stages?.length) { const names = b.stages.map((s) => s.name); return names.flatMap((n, i) => steps.filter((s) => s.phase === n || (i === names.length - 1 && !names.includes(s.phase))).map((s) => ({ ...s, phase: n }))); }
  return steps.length ? byPhase(steps) : KINDS[kind].asks.map((a) => ({ phase: tx("먼저 해 볼 일"), title: a.t, why: "", request: a.text }));
}

/** 점검 (AI 없이): 어디쯤 왔는지, 놓치기 쉬운 것, 다음에 할 일 */
export function bookCheck(done: number, items: SuggestionRow[], know: string[]): string {
  const next = items.find((s) => s.state === "open");
  return [
    done ? next?.phase ? tx("지금까지 {0}가지를 끝냈고, 지금은 '{1}' 단계예요.", [done, next.phase]) : tx("지금까지 {0}가지를 끝냈어요.", [done]) : tx("아직 시작한 일이 없어서, 첫걸음을 하나 골라 뒀어요."),
    know.length ? tx("놓치기 쉬운 것: {0}", [know[done % know.length]]) : "",
    next ? tx("다음은 이 일을 추천해요: \"{0}\"", [next.title]) + (next.why ? `\n${next.why}` : "") : tx("순서표의 일을 모두 끝냈어요. [새로 제안받기]를 누르면 다음 단계를 찾아볼게요."),
  ].filter(Boolean).join("\n\n");
}
/** 몇 가지 일을 끝낼 때마다 점검하는지 */
export const CHECK_EVERY = 3;

/** "뭐부터 해야 할지 모르겠어"처럼 할 일을 물어보는 말 */
const HELP_RE = /(뭐|무엇|뭘|어떤\s*(일|걸|것)).{0,14}(해야|할지|하면|부터|시킬|맡길)|할\s*일.{0,8}(추천|제안|알려)|what (should|can|do) (i|we) (do|start)|where (do|should) (i|we) (start|begin)|suggest .{0,20}(next|to do|tasks?)/i;
export const wantsHelp = (t: string) => t.length < 70 && HELP_RE.test(t);

/** 대화에서 되묻는 질문 카드 */
export type AskExtra = { type: "ask"; questions: BookQ[]; request: string; fileIds: string[]; suggestionId?: string };
export type StepsExtra = { type: "steps" } | { type: "next"; id: string } | { type: "week"; ids: string[] };
/** 대화 안의 [내 이메일 연결하기] 버튼 */
export type MailExtra = { type: "mail" };
export type Extra = AskExtra | StepsExtra | MailExtra;

/** 무엇을 받고 싶은지 알 수 없는 짧은 부탁 (예: "쇼핑몰 운영", "홍보 해줘") — 체험 모드에서만 쓴다 */
export function vagueAsk(text: string, goal: string): BookQ[] | null {
  if (!/^.{1,16}(운영|사업|준비|기획|홍보|마케팅|설립)\s*(좀\s*)?(해\s?줘|해\s?주세요|하고 싶어요?|도와\s?줘|도와\s?주세요)?[.!~]*$|^(help me )?(run|start|plan|promote) [\w' ]{2,30}[.!]?$/i.test(text.trim())) return null;
  const b = bookFor(text) ?? bookFor(goal);
  return [...(b ? [...b.qs].slice(0, 2) : []),
    { q: tx("먼저 어떤 결과물을 받고 싶으세요?"), why: tx("받고 싶은 모양에 따라 맡길 팀원이 달라져요"), c: [tx("조사 보고서"), tx("실행 계획표"), tx("바로 쓸 글"), tx("만들어진 화면")], pick: 1 }]
    .map((q) => ({ q: q.q, why: q.why, c: [...q.c], pick: q.pick }));
}
