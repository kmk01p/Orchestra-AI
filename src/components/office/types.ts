import { lang, trDeep, tx } from "@/lib/i18n";
import { dayKey, when, type Plan } from "@/lib/schedule";
import type { Kind } from "@/lib/org/types";
import type { Bot, Session } from "./Scene";

export type StateBot = Bot & { mission: string; model_tier: string; role: "lead" | "member" | "hr"; field: string | null; parent_id: string | null;
  employment: string; contract_project: string | null; contract_until: string | null; status: string };
export type StateSession = Session & { task_id: string; status: string; model: string; tokens_used: number; token_budget: number };
export type Task = { id: string; title: string; status: string; round_trips: number; updated_at: string; created_at: string; owner: string; owner_id: string; owner_field: string | null;
  project: string; dispatched: boolean; depends_on: string | null; depends_title: string | null; depends_status: string | null; source: string; reviewer: string | null;
  approval_kind: string | null; review_note: string | null; deliverable_id: string | null; running: "author" | "review" | null;
  group_id?: string | null; stage?: number; waiting?: boolean;
  due_at?: string | null; start_at?: string | null; resume_at?: string | null; pages?: number; plan_state?: "proposed" | "accepted" | null; plan?: Plan | null;
  sections?: { done: number; ok: number; total: number } | null;
  handoffs?: number; run?: { exit_code: number | null; timed_out: boolean; error: string | null; ms: number } | null };
export type Approval = { id: string; kind: string; summary: string; payload: { deliverableId?: string; review?: string; reviewer?: string | null; maker?: string; botId?: string; actions?: { plugin: string; tool: string; args: Record<string, unknown>; summary: string }[]; [k: string]: unknown };
  created_at: string; task_id: string | null; requester: string; requester_id: string };
export type OfficeState = {
  tenant: { office_design?: string; id: string; name: string; goal?: string; kind: Kind; plan: string; max_members: number | null };
  wallet: { balance: number }; lead: string | null; bots: StateBot[]; sessions: StateSession[]; tasks: Task[];
  approvals: Approval[]; meeting: { id: string; topic: string; status: string } | null;
  stats: { tasks: number; decided: number; meetings: number; routines: number; profile: boolean | null; ai: number };
  feed: { id: number; text: string; created_at: string }[]; hr: { cap: number | null; calls: number }; mock: boolean; now: string; sandbox?: boolean;
};

export const APPROVAL_LABEL: Record<string, string> = trDeep({
  code_merge: "코드 반영(머지)", production_deploy: "서비스 배포", external_email: "외부로 보내기", payment: "결제",
  certificate_issue: "수료증 발급", bot_termination: "팀원 내보내기", org_change: "조직 변경", plugin_action: "플러그인에서 만들기",
});
export const ACTIVITY_LABEL: Record<string, { t: string; cls: string }> = trDeep({
  offline: { t: "퇴근", cls: "" }, arriving: { t: "출근 중", cls: "" }, idle: { t: "쉬는 중", cls: "ok" }, working: { t: "일하는 중", cls: "acc" },
  visiting: { t: "자리 비움", cls: "warn" }, meeting: { t: "회의 중", cls: "warn" }, awaiting_approval: { t: "결재 기다림", cls: "warn" }, leaving: { t: "퇴근 중", cls: "" },
});
export const TIER_NAME: Record<string, string> = trDeep({ light: "가볍고 빠름", coding: "만들기", reasoning: "깊이 생각" });
export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  return s < 60 ? tx("방금") : s < 3600 ? tx("{0}분 전", [Math.floor(s / 60)]) : s < 86400 ? tx("{0}시간 전", [Math.floor(s / 3600)]) : tx("{0}일 전", [Math.floor(s / 86400)]);
};
export const DAY_NAMES = trDeep(["일", "월", "화", "수", "목", "금", "토"]);
export const APPROVAL_KIND_LIST = ["production_deploy", "code_merge", "external_email", "payment", "certificate_issue"] as const;

/** 작업 한 단계의 지금 상태를 쉬운 말로 */
export function stepState(t: Task): { label: string; cls: string; n: number } {
  const sec = t.sections?.total ? t.sections : null;
  if (t.status === "done") return { label: tx("완료"), cls: "ok", n: 4 };
  if (t.status === "cancelled") return { label: tx("취소됨"), cls: "", n: 4 };
  if (t.status === "failed") return { label: tx("멈춤"), cls: "bad", n: 4 };
  if (t.status === "awaiting_approval") return { label: tx("결재 기다림"), cls: "warn", n: 3 };
  if (t.resume_at && new Date(t.resume_at).getTime() > Date.now()) return { label: tx("잠시 쉬는 중 · {0}에 이어서", [when(t.resume_at)]), cls: "warn", n: 1 };
  if (t.status === "in_review") return { label: sec ? tx("작업 중 · 검수 {0}/{1}", [sec.ok, sec.total]) : tx("작업 중 · 검수"), cls: "acc", n: 2 };
  if (t.status === "in_progress") return { label: sec ? tx("작업 중 · {0}/{1}", [sec.done, sec.total]) : t.round_trips > 0 ? tx("작업 중 · 고치기 {0}번째", [t.round_trips]) : tx("작업 중"), cls: "acc", n: 1 };
  if (t.plan_state === "proposed") return { label: tx("기한 확인 기다림"), cls: "warn", n: 0 };
  if (t.status === "queued" && !t.dispatched) return { label: tx("시작 대기"), cls: "", n: 0 };
  if (t.start_at && new Date(t.start_at).getTime() > Date.now()) return { label: tx("예약 · {0}", [when(t.start_at)]), cls: "", n: 0 };
  if (t.waiting || (t.depends_on && t.depends_status !== "done")) return { label: tx("앞 단계 기다림"), cls: "", n: 0 };
  return { label: tx("곧 시작"), cls: "", n: 0 };
}
export const isOpen = (t: { status: string }) => ["queued", "in_progress", "in_review", "awaiting_approval"].includes(t.status);
/** D-3, 오늘 마감, 2일 지남 */
export function dday(due: string): { label: string; cls: string } {
  const n = Math.round((Date.parse(`${dayKey(new Date(due))}T00:00:00Z`) - Date.parse(`${dayKey(new Date())}T00:00:00Z`)) / 86400000);
  if (new Date(due).getTime() < Date.now()) return { label: n === 0 ? tx("오늘 기한 지남") : tx("{0}일 지남", [-n]), cls: "bad" };
  return n === 0 ? { label: tx("오늘 마감"), cls: "warn" } : { label: `D-${n}`, cls: n <= 2 ? "warn" : "" };
}
/** 첫 작업부터 이어지는 단계들 (팀장이 1~4단계로 나눠 준 일). 같은 묶음(group_id)이면 동시에 하는 일까지 단계 순서대로 */
export function chainOf(tasks: Task[], firstId: string): Task[] {
  const head = tasks.find((t) => t.id === firstId);
  if (head?.group_id) {
    return tasks.filter((t) => t.group_id === head.group_id)
      .sort((a, b) => (a.stage ?? 0) - (b.stage ?? 0) || a.created_at.localeCompare(b.created_at)).slice(0, 8);
  }
  const out: Task[] = [];
  let cur = tasks.find((t) => t.id === firstId);
  while (cur && out.length < 6) { out.push(cur); const id: string = cur.id; cur = tasks.find((t) => t.depends_on === id); }
  return out;
}

/** 코드 실행 결과를 쉬운 말로 */
export function runState(r: Task["run"]): { label: string; cls: string } | null {
  if (!r) return null;
  if (r.error) return { label: tx("실행 못 함"), cls: "" };
  if (r.timed_out) return { label: tx("실행 시간 초과"), cls: "bad" };
  return r.exit_code === 0 ? { label: tx("실행 통과 · {0}초", [(r.ms / 1000).toFixed(1)]), cls: "ok" } : { label: tx("실행 실패"), cls: "bad" };
}

/**
 * 저장된 팀 정보(분야·직함·하는 일·프로젝트 이름 등)가 한국어 기본값이면 화면 언어로 보여 준다.
 * (회사를 한국어로 만든 뒤 화면만 다른 언어로 바꿨을 때. 사전에 없는 글은 그대로)
 */
const data = (s: string | null | undefined) => (s && lang() !== "ko" && /[가-힣]/.test(s) ? tx(s) : s ?? null);
export function localize(j: OfficeState): OfficeState {
  if (lang() === "ko") return j;
  return {
    ...j,
    bots: j.bots.map((b) => ({ ...b, title: data(b.title) ?? b.title, field: data(b.field), mission: data(b.mission) ?? b.mission })),
    tasks: j.tasks.map((t) => ({ ...t, title: data(t.title) ?? t.title, project: data(t.project) ?? t.project, owner_field: data(t.owner_field), depends_title: data(t.depends_title) })),
  };
}
