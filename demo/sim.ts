import { mockSummary } from "@/lib/engine/mock-summary";
import { tx } from "@/lib/i18n";
/**
 * 체험판용 '가짜 서버' (v1.1) — 브라우저 안에서 진짜 서버(API + 일 처리 엔진)와 같은 순서로 움직인다.
 * 화면 코드는 진짜 앱과 같은 것을 쓰고, fetch("/api/...") 만 여기로 돌린다.
 * 구조: 대표 → 팀장 1명 → 분야별 팀원 (+ 인사팀 아틀라스). 엔진 흐름은 src/lib/engine/handlers.ts 체험 모드와 같다.
 * 데이터는 이 브라우저 메모리에만 있고, 어디에도 보내지 않는다.
 */
import { trOrg } from "@/lib/org/translate";
import { extractText } from "@/lib/file-text";
import { mockCall, mockCode, mockDeliverable, mockFromTemplate, mockHandoff, mockMeetingLine, mockMeetingSummary, mockReview, mockRun, mockTriage } from "@/lib/engine/mock";
import { firstLine, guessKind, rememberRequest, textScore, type MemoryKind, type MemorySource } from "@/lib/memory-text";
import { isCodeField, parseCode, resultMd, type SandboxResult } from "@/lib/sandbox";
import { RECIPES, planRecipe } from "@/lib/org/recipes";
import { guessByKey, searchBundled } from "@/lib/ai/catalog-list";
import { bookCheck, bookGuide, bookSteps, CHECK_EVERY, vagueAsk, wantsHelp, type Extra, type Guide, type Step, type SuggestionRow } from "@/lib/guide-text";
import { libKind, requestTitle, snippetOf } from "@/lib/library-text";
import { amount, bookRoad, checkAsk, checkLines, dueChecks, metricState, metricStep, roadStages, weekPick, weekText, type CheckRow, type MetricRow } from "@/lib/road";
import { AREAS } from "@/lib/org/areas";
import { presetFor } from "@/lib/org/preset-for";
import { PRESETS } from "@/lib/org/presets";
import { ATLAS, leadSoul, memberSoul, withExtra } from "@/lib/org/soul";
import { CHECKER_RE, REVIEWER_RE, type Kind, type Org } from "@/lib/org/types";
import { josa, quoted } from "@/lib/ko";
import { parseSchedule, whenText } from "@/lib/calendar";
import { findDeadline, fromKst, makePlan, occurrences, parseDue, parsePages, parseRepeat, parseStart, planWords, PROPOSE_PAGES, repeatText, when, type Plan } from "@/lib/schedule";

type Tier = "reasoning" | "coding" | "light";
type Act = "offline" | "arriving" | "idle" | "working" | "visiting" | "meeting" | "awaiting_approval" | "leaving";
type Role = "lead" | "member" | "hr";
type Bot = {
  id: string; name: string; title: string; mission: string; model_tier: Tier; is_system: boolean; role: Role; field: string | null; parent_id: string | null;
  avatar: number; desk: number; activity: Act; activity_label: string | null; activity_target: string | null; employment: string;
  contract_project: string | null; contract_until: string | null; status: string; soul_md: string; soul_extra: string; calls: number; task_minutes?: number | null;
  doc_template?: string | null; template_file_id?: string | null;
};
type Sess = { id: string; task_id: string; manager_bot_id: string; member_id: null; label: string; purpose: string; status: string;
  model: string; tokens_used: number; token_budget: number; created_at: string; events: { type: string; content: string; at: string }[] };
type Task = { id: string; title: string; status: string; round_trips: number; created_at: string; updated_at: string; owner_bot_id: string; project: string;
  brief: string; model_tier: Tier; approval_kind: string | null; approval_summary: string | null; feedback: string | null;
  dispatched: boolean; depends_on: string | null; reviewer_bot_id: string | null; review_note: string | null; source: string;
  group_id?: string | null; stage?: number; after_ids?: string[]; due_at?: string | null; start_at?: string | null; pages?: number; plan_state?: "proposed" | "accepted" | null; plan?: Plan | null; starred?: boolean; topic?: number | null; };
type Line = { who: "bot" | "user" | "system"; name: string; text: string; at: string };
type Meeting = { id: string; topic: string; goal: string; bot_ids: string[]; critic_id: string | null; rounds: number; turn: number; status: string;
  transcript: Line[]; summary: ReturnType<typeof mockMeetingSummary> | null; task_id: string | null; created_at: string };
type Routine = { id: string; bot_id: string; text: string; at_time: string; days: number[]; month_day: number | null; enabled: boolean; last_run_at: string | null };
type Deliv = { id: string; task_id: string; title: string; content: string; version: number; created_at: string };
type Appr = { id: string; kind: string; summary: string; payload: Record<string, unknown>; created_at: string; task_id: string | null;
  requested_by: string; status: string; decision_note: string | null };
type Mem = { id: number; content: string; kind: MemoryKind; source: MemorySource; pinned: boolean; scope: string; uses: number; task_id: string | null; created_at: string; score?: number };
type Run = { task_id: string; deliv_id: string; exit_code: number | null; timed_out: boolean; error: string | null; ms: number; stderr: string; stdout: string;
  id?: string; command?: string; files?: { path: string }[]; at?: string; version?: number };
type Msg = { id: number; bot_id: string; author: string; content: string; task_id: string | null; file_ids?: string[]; extra?: Extra | null; topic?: number | null; created_at: string };
type Sug = Step & { id: string; task_id: string | null; started: number; hidden?: boolean };
type RefF = { id: string; name: string; mime: string; size: number; chars: number; note: string | null; created_at: string; blob: Blob; text?: string; summary?: string | null; summary_state?: string | null };

const MODEL: Record<Tier, string> = { reasoning: "gemini-2.5-pro", coding: "gemini-2.5-flash", light: "gemini-2.5-flash-lite" };
const LABEL: Record<string, string> = { code_merge: "코드 반영(머지)", production_deploy: "서비스 배포", external_email: "외부 발송", payment: "결제", certificate_issue: "수료증 발급", plugin_action: "플러그인에서 만들기" };
const AVATARS = [0, 2, 4, 6, 7, 8, 9, 10, 1, 3, 5];
const clean = (s: string) => s.replace(/[[\]]/g, "").trim() || "작업";
const now = () => new Date().toISOString();
let seq = 1;
const uid = () => `d${Date.now().toString(36)}${(seq++).toString(36)}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fresh = () => ({
  user: null as null | { email: string; name: string },
  workspace: false, tenant: { name: "내 회사", kind: "company" as Kind }, goal: "", asked: 0, topic: "", qa: [] as string[],
  guide: null as Guide | null, sugs: [] as Sug[], checks: [] as CheckRow[], metrics: [] as MetricRow[], pending: false, design: "basic",
  bots: [] as Bot[], sessions: [] as Sess[], tasks: [] as Task[], delivs: [] as Deliv[], approvals: [] as Appr[], msgs: [] as Msg[],
  feed: [] as { id: number; text: string; created_at: string }[],
  usedToday: 0, callsToday: 0, hrNotified: {} as Record<string, string>, busyAt: {} as Record<string, number>,
  meetings: [] as Meeting[], routines: [] as Routine[], org: null as Org | null,
  mems: [] as Mem[], events: [] as { id: string; title: string; starts_at: string; minutes: number; note: string; created_by: string }[], handoffs: [] as { task_id: string; from: string; to: string; reason: string }[], runs: [] as Run[],
  profile: {} as { name?: string; role?: string; about?: string },
  files: [] as RefF[],
  ai: [] as { id: string; provider: string; name: string; key_hint: string; models: Record<string, string[]>; enabled: boolean; free: boolean; last_error: string | null; last_ok_at: string | null; base_url: string | null }[],
  rules: { auto_offduty_minutes: 20 as number | null, task_minutes: null as number | null, daily_call_cap: 300 as number | null, saver_at_pct: 80,
    daily_credit_cap: null as number | null, approval_kinds: ["code_merge", "production_deploy", "external_email", "payment", "certificate_issue"], max_round_trips: 3, session_token_budget: 60000, custom_rules: [] as string[] },
});
let S = fresh();

function spend(b: Bot | null) { S.callsToday += 1; S.usedToday += 0; if (b) b.calls++; }

class HttpErr extends Error { constructor(public status: number, msg: string) { super(msg); } }
const bot = (id: string) => S.bots.find((b) => b.id === id && b.status === "active") ?? null;
const lead = () => S.bots.find((b) => b.role === "lead" && b.status === "active") ?? null;
const atlas = () => S.bots.find((b) => b.role === "hr" && b.status === "active") ?? null;
const members = () => S.bots.filter((b) => b.role === "member" && b.status === "active").sort((a, b) => a.desk - b.desk);
const isReviewer = (b: Bot) => REVIEWER_RE.test(`${b.field ?? ""} ${b.title}`);
function setAct(id: string, activity: Act, label: string | null = null, target: string | null = null) {
  const b = S.bots.find((x) => x.id === id); if (b) Object.assign(b, { activity, activity_label: label, activity_target: target });
  S.busyAt[id] = Date.now();
}
function say(botId: string, content: string, author = "bot", taskId: string | null = null, extra: Extra | null = null, topic: number | null = null) {
  S.msgs.push({ id: S.msgs.length + 1, bot_id: botId, author, content, task_id: taskId, extra, topic: topic ?? S.tasks.find((t) => t.id === taskId)?.topic ?? null, created_at: now() });
}
/** 모든 보고는 팀장 대화방으로 */
function tell(content: string, taskId: string | null = null, author = "bot", extra: Extra | null = null) { const l = lead(); if (l) say(l.id, content, author, taskId, extra); }
const sayIn = say;
function log(text: string) { S.feed.unshift({ id: S.feed.length + 1, text, created_at: now() }); S.feed.length = Math.min(S.feed.length, 20); }
const later = (sec: number, fn: () => unknown) => setTimeout(() => { Promise.resolve(fn()).catch((e) => console.error(e)); }, sec * 1000);
function settle(id: string, expect?: Act) {
  const b = S.bots.find((x) => x.id === id); if (!b) return;
  if (expect && b.activity !== expect) return;
  if (b.activity === "arriving" || b.activity === "visiting") setAct(id, "idle");
  else if (b.activity === "leaving") setAct(id, "offline");
}
function refreshSouls() {
  const l = lead(); if (!l || !S.org) return;
  const ms = members();
  l.soul_md = withExtra(leadSoul({ name: l.name, title: l.title, mission: l.mission, model_tier: l.model_tier }, ms.map((m) => ({ name: m.name, field: m.field ?? "", role: m.mission })), S.org), l.soul_extra);
  for (const m of ms) m.soul_md = withExtra(memberSoul({ name: m.name, field: m.field ?? "", role: m.mission }, l.name, S.org), m.soul_extra);
}

// ───────── 회사 기억 (src/lib/memory.ts 글자 검색과 같은 규칙. 체험판은 의미 검색 없이) ─────────
let memSeq = 1;
function remember(content: string, kind: MemoryKind, source: MemorySource, taskId: string | null = null, pinned = false) {
  const c = content.replace(/\s+/g, " ").trim().slice(0, 1000);
  if (c.length < 2) return null;
  const dup = S.mems.find((x) => x.content === c); if (dup) return dup.id;
  if (pinned && S.mems.filter((x) => x.pinned).length >= 20) throw new HttpErr(409, "고정 기억은 20개까지예요. 다른 것을 먼저 풀어 주세요.");
  const m: Mem = { id: memSeq++, content: c, kind, source, pinned, scope: "org", uses: 0, task_id: taskId, created_at: now() };
  S.mems.unshift(m);
  const loose = S.mems.filter((x) => !x.pinned);
  if (loose.length > 500) S.mems = S.mems.filter((x) => x !== loose[loose.length - 1]);
  return m.id;
}
function recall(query: string, k = 6, touch = false): Mem[] {
  const pinned = S.mems.filter((x) => x.pinned).slice(0, 5);
  const found = S.mems.filter((x) => !x.pinned).map((x) => ({ ...x, score: textScore(query, x.content) }))
    .filter((x) => x.score >= 0.08).sort((a, b) => b.score - a.score).slice(0, k);
  const all = [...pinned, ...found];
  if (touch) for (const x of all) { const o = S.mems.find((y) => y.id === x.id); if (o) o.uses++; }
  return all;
}
const memQuery = (t: Task) => `${t.title} ${t.brief.split("\n")[0].replace(/^목표:\s*/, "")}`;

/** 체험판 샌드박스: 진짜 앱은 Docker 1회용 컨테이너에서 실행한다. 체험판은 같은 코드의 실행 결과를 예시로 보여 준다 */
const demoRun = (task: { title: string; brief: string }, version: number): SandboxResult => ({ ...mockRun(task, version), timed_out: false, duration_ms: 240, files: [] });

// ───────── 팀 확정 (src/lib/org/apply.ts) ─────────
function mk(p: Partial<Bot> & { name: string; role: Role }): Bot {
  return { id: uid(), title: "", mission: "", model_tier: "light", is_system: p.role === "hr", field: null, parent_id: null, avatar: 0, desk: 0,
    activity: "arriving", activity_label: null, activity_target: null, employment: "permanent", contract_project: null, contract_until: null,
    status: "active", soul_md: "", soul_extra: "", calls: 0, ...p };
}
function applyOrg(org: Org) {
  S.tenant = { name: org.org_name, kind: org.kind };
  S.org = org;
  S.bots.forEach((b) => { b.status = "retired"; b.activity = "offline"; });
  const a = mk({ name: ATLAS.name, title: ATLAS.title, mission: ATLAS.mission, role: "hr", field: ATLAS.field, avatar: 11, desk: -1 });
  const l = mk({ name: org.lead.name, title: org.lead.title || (org.kind === "university" ? tx("학과장") : tx("팀장")), mission: org.lead.mission, model_tier: org.lead.model_tier, role: "lead", avatar: 5, desk: 0 });
  S.bots.push(a, l);
  org.members.forEach((m, i) => S.bots.push(mk({ name: m.name, title: tx("{0} 담당", [m.field]), mission: m.role, model_tier: m.model_tier, role: "member", field: m.field,
    parent_id: l.id, avatar: AVATARS[i % AVATARS.length], desk: i + 1 })));
  refreshSouls();
  a.soul_md = `# ${ATLAS.name}\n${ATLAS.mission}`;
  S.bots.filter((b) => b.status === "active").forEach((b, i) => later(3 + i * 0.5, () => settle(b.id, "arriving")));
  log(tx("팀이 꾸려졌어요. {0} {1} 팀원 {2}명이 출근합니다.", [l.name, josa(l.title, "과/와"), org.members.length]));
}

// ───────── 로드맵과 제안 (src/lib/guide.ts 체험 모드와 같다. 계산은 진짜 앱과 같은 파일을 쓴다) ─────────
const today = () => new Date().toISOString().slice(0, 10);
const topicOf = () => `${S.guide?.field ?? ""} ${S.goal} ${S.tenant.name}`;
function sugRows(): SuggestionRow[] {
  return S.sugs.filter((s) => !s.hidden).map(({ started, hidden: _h, ...s }) => {
    const g = s.task_id ? S.tasks.filter((t) => t.id === s.task_id || t.group_id === s.task_id) : [];
    const state = g.length && g.every((t) => t.status === "done") ? "done" : g.some((t) => ["queued", "in_progress", "in_review", "awaiting_approval"].includes(t.status)) || (!s.task_id && started > Date.now() - 180000) ? "doing" : "open";
    return { ...s, state } as SuggestionRow;
  });
}
function roadmap() {
  const items = sugRows(), stages = items.length ? roadStages(S.guide, items, bookRoad(S.tenant.kind, topicOf()).stages) : [];
  return { items, stages, checks: S.checks, due: dueChecks(S.checks, stages), metrics: S.metrics.map((m) => ({ ...m, ...metricState(m, today()) })), today: today() };
}
const doneCount = () => new Set(S.tasks.filter((t) => t.status === "done" && t.source !== "meeting").map((t) => t.group_id ?? t.id)).size;
function addStep(s: Step): string {
  const first = sugRows().find((x) => x.state === "open"), at = first ? S.sugs.findIndex((x) => x.id === first.id) : S.sugs.length, id = uid();
  S.sugs.splice(at, 0, { ...s, id, task_id: null, started: 0 }); return id;
}
function startStep(id: string, text: string) {
  const l = lead(), s = S.sugs.find((x) => x.id === id); if (!l || !s) throw new HttpErr(404, "제안을 찾을 수 없어요.");
  Object.assign(s, { task_id: null, started: Date.now() }); say(l.id, text, "user"); later(0, () => managerHandle({ text, sug: id }));
}
function pend(sec: number, fn: () => void) { if (S.pending) return; S.pending = true; later(sec, () => { S.pending = false; fn(); }); }
function guidePlan(refresh = false) {
  const l = lead(); if (!l) return;
  const book = bookGuide(S.tenant.kind, topicOf()), g: Guide = S.guide ?? book; S.guide = { ...g, stages: g.stages ?? bookRoad(S.tenant.kind, topicOf()).stages, sources: g.sources ?? book.sources };
  S.sugs = S.sugs.filter((s) => s.task_id || s.started);
  const have = new Set(S.sugs.map((s) => s.title)), steps = bookSteps(S.tenant.kind, topicOf(), g.scope).filter((s) => !have.has(s.title));
  S.sugs.push(...steps.map((s) => ({ ...s, id: uid(), task_id: null, started: 0 })));
  const r = bookRoad(S.tenant.kind, topicOf());
  if (!S.checks.length) S.checks = r.checks.map((c) => ({ ...c, id: uid(), state: "open" as const }));
  if (!S.metrics.length) S.metrics = r.metrics.map((x) => ({ ...x, id: uid(), target: null, due: null, entries: [] }));
  if (!steps.length) { if (refresh) say(l.id, tx("지금은 더 제안할 일이 없어요. 하고 싶은 일을 편하게 말씀해 주세요.")); return; }
  say(l.id, [refresh ? tx("지금까지 한 일을 보고 다음 할 일을 다시 골랐어요.") : tx("맡기실 일을 먼저 살펴보고, 할 일을 순서대로 정리했어요. 잘 모르셔도 괜찮아요. 하나를 고르시면 제가 나머지를 챙길게요."), g.summary].filter(Boolean).join("\n\n"), "bot", null, { type: "steps" });
  log(tx("할 일 {0}가지를 제안했어요", [steps.length]));
}
function guideReview(week: boolean) {
  const l = lead(); if (!l || !S.guide) return;
  const behind = roadmap().metrics.filter((m) => m.state === "behind").slice(0, 2).flatMap((m) => {
    const s = metricStep(m), old = sugRows().find((x) => x.title === s.title && x.state !== "done");
    return old ? (old.state === "open" ? [old.id] : []) : [addStep({ ...s, phase: roadmap().stages.find((x) => x.now)?.name ?? "" })];
  });
  const r = roadmap(), n = doneCount(), picks = weekPick(r.items, behind), next = picks[0]?.id;
  let text = week ? weekText(r.stages, picks, r.due) : [bookCheck(n, r.items, S.guide.know), checkLines(r.due)].filter(Boolean).join("\n\n");
  const stale = r.metrics.filter((m) => m.stale).slice(0, 3);
  if (week && stale.length) text += `\n\n${tx("숫자도 적어 주세요: {0}", [stale.map((m) => m.name).join(", ")])}`;
  S.guide = { ...S.guide, checked_done: n, checked_at: now() };
  if (week) say(l.id, `${tx("이번 주 계획을 세워 봤어요.")}\n\n${text}`, "bot", null, picks.length ? { type: "week", ids: picks.map((s) => s.id) } : { type: "steps" });
  else say(l.id, `${tx("프로젝트를 점검해 봤어요.")}\n\n${text}`, "bot", null, next ? { type: "next", id: next } : { type: "steps" });
  log(week ? tx("이번 주 할 일을 제안했어요") : tx("프로젝트를 점검하고 다음 할 일을 제안했어요"));
}

// ───────── 인사팀 (src/lib/engine/hr.ts · hr_auto_offduty · hrGuard) ─────────
function wakeIfAway(b: Bot) {
  if (b.activity !== "offline" && b.activity !== "leaving") return 0;
  setAct(b.id, "arriving"); later(3.5, () => settle(b.id, "arriving"));
  log(tx("인사팀: 일이 생겨서 {0} 님이 다시 출근해요", [b.name]));
  return 4;
}
function shiftAll(action: "start" | "end") {
  const list = action === "start"
    ? S.bots.filter((x) => x.status === "active" && x.role !== "hr" && x.activity === "offline")
    : S.bots.filter((x) => x.status === "active" && x.role === "member" && x.activity === "idle");
  const to: Act = action === "start" ? "arriving" : "leaving";
  list.forEach((x, i) => { setAct(x.id, to); later(3.5 + i * 0.4, () => settle(x.id, to)); });
  log(action === "start" ? tx("출근: 팀원들이 자리로 들어와요") : tx("퇴근: 쉬고 있는 팀원들이 퇴근해요"));
  return list.length;
}
/** 하루 한도에 닿았으면 true. 인사팀이 하루에 한 번만 팀장 대화방에 알린다 */
function overCalls() {
  const cap = S.rules.daily_call_cap; if (!cap) return false;
  const day = new Date().toDateString();
  if (S.callsToday >= cap) {
    if (S.hrNotified.cap !== day) { S.hrNotified.cap = day; tell(tx("인사팀: 오늘 AI 사용 한도({0}번)를 다 썼어요. 내일 다시 일할게요. 급하면 더 보기 › 비용·안전에서 한도를 늘려 주세요.", [cap]), null, "system"); }
    return true;
  }
  if (S.callsToday >= (cap * S.rules.saver_at_pct) / 100 && S.hrNotified.saver !== day) {
    S.hrNotified.saver = day;
    tell(tx("인사팀: 오늘 AI 사용이 한도의 {0}%를 넘어서 '알뜰 모드'로 바꿨어요. 남은 일은 가벼운 모델로 처리해요.", [S.rules.saver_at_pct]), null, "system");
  }
  return false;
}
setInterval(() => {
  const min = S.rules.auto_offduty_minutes; if (!min) return;
  const busy = new Set(S.tasks.filter((t) => !["done", "failed", "cancelled"].includes(t.status)).map((t) => t.owner_bot_id));
  const gone = members().filter((x) => x.activity === "idle" && !busy.has(x.id) && Date.now() - (S.busyAt[x.id] ?? Date.now()) > min * 60000);
  gone.forEach((x, i) => {
    setAct(x.id, "leaving"); later(3.5 + i * 0.4, () => settle(x.id, "leaving"));
    tell(tx("인사팀: 일이 없는 {0} 님을 퇴근시켰어요. 일을 맡기면 바로 다시 출근해요.", [x.name]), null, "system");
  });
}, 30000);

// ───────── 엔진 (src/lib/engine/handlers.ts 체험 모드와 같은 흐름) ─────────
async function managerHandle(p: { text: string; source?: string; sug?: string; ask?: string; topic?: number | null }) {
  const say = (id: string, text: string, author = "bot", taskId: string | null = null, extra: Extra | null = null) => sayIn(id, text, author, taskId, extra, p.topic ?? null);
  const l = lead(); if (!l) return;
  const team = members();
  const asked = rememberRequest(p.text);
  if (asked) {
    remember(asked, guessKind(asked), "user");
    say(l.id, tx("기억해 둘게요. 앞으로 팀원들이 일할 때 참고해요: \"{0}\"", [asked.slice(0, 80)]));
    log(tx("회사 기억에 저장: {0}", [asked.slice(0, 40)]));
    return;
  }
  const routine = p.source === "routine";
  const text = p.ask ? `${p.ask}\n\n## 팀장이 되물은 것과 대표의 답\n${p.text}` : p.text;
  const rep = routine || p.sug ? null : parseRepeat(p.ask ?? p.text);
  if (rep) {
    S.routines.push({ id: uid(), bot_id: l.id, text: p.text, at_time: rep.at, days: rep.days, month_day: rep.monthDay, enabled: true, last_run_at: now() });
    const next = occurrences(rep, new Date(), new Date(Date.now() + 70 * 86400000), 1)[0];
    say(l.id, tx("{0}마다 알아서 할게요. 이제 따로 말씀하지 않으셔도 돼요.\n다음 실행: {1}\n고치거나 끄려면 더 보기 › 반복 업무를 눌러 주세요.", [repeatText(rep), next ? when(next) : ""]));
    log(tx("반복 업무 예약: {0}", [repeatText(rep)]));
    return;
  }
  const ev = routine || p.sug || p.ask ? null : parseSchedule(p.text);
  if (ev) {
    S.events.push({ id: uid(), ...ev, note: "", created_by: "team" });
    say(l.id, tx("{0}에 \"{1}\" 일정을 넣었어요. 아래 캘린더 탭에서 볼 수 있어요.", [whenText(ev), ev.title]));
    log(tx("일정 추가: {0}", [ev.title]));
    return;
  }
  if (!routine && !p.ask && !p.sug && wantsHelp(p.text)) {
    if (sugRows().some((s) => s.state === "open")) say(l.id, tx("이 순서로 하시면 돼요. 맨 위 것부터 눌러 보세요. 바로 맡겨도 되고, 고쳐서 맡겨도 돼요."), "bot", null, { type: "steps" });
    else { say(l.id, tx("지금 상황에 맞는 할 일을 찾아볼게요. 잠시만 기다려 주세요.")); pend(2, () => guidePlan(true)); }
    return;
  }
  setAct(l.id, "working", tx("요청 정리 중"));
  await wait(1200);
  spend(l);
  const busy = new Map<string, number>();
  for (const x of S.tasks) if (["queued", "in_progress", "in_review"].includes(x.status) && x.dispatched) busy.set(x.owner_bot_id, (busy.get(x.owner_bot_id) ?? 0) + 1);
  const vague = routine || p.ask || p.sug ? null : vagueAsk(text, S.goal);
  if (vague) { say(l.id, tx("더 잘 맞는 결과를 드리려고 몇 가지만 여쭤볼게요."), "bot", null, { type: "ask", questions: vague, request: p.text, fileIds: [] }); setAct(l.id, "idle"); return; }
  const t = mockTriage(l as never, team as never, text, busy, p.sug ? S.sugs.find((x) => x.id === p.sug)?.title : "");
  const steps = t.steps.slice(0, 4);
  if (t.action === "answer" || !steps.length || !team.length) { say(l.id, t.reply || tx("네, 말씀해 주세요.")); setAct(l.id, "idle"); return; }
  const project = (t.project || "일반").slice(0, 30);
  // 같은 분야 여러 명이면 together(동시에) 단계가 같은 stage로 묶인다 (서버 엔진과 같은 규칙)
  let first: string | null = null; let stage = -1; let prevStage: string[] = []; let curStage: string[] = [];
  const starters: string[] = [];
  const who: Bot[] = [];
  for (const st of steps) {
    if (!(st.together && stage >= 0)) { stage++; if (curStage.length) prevStage = curStage; curStage = []; }
    const makers = team.filter((m) => !isReviewer(m));
    const owner = team.find((m) => m.name === st.member.trim()) ?? makers[0] ?? team[0];
    const approval = st.approval_kind !== "none" && S.rules.approval_kinds.includes(st.approval_kind) ? st.approval_kind : null;
    const title = (st.title || p.text).slice(0, 40);
    const after = stage === 0 ? [] : prevStage;
    const task = newTask({ owner_bot_id: owner.id, title, brief: st.brief || text, model_tier: st.tier, approval_kind: approval,
      approval_summary: approval ? (st.approval_summary || `${title} 실행`) : null, project, depends_on: after[0] ?? null, source: p.source === "routine" ? "routine" : "chat",
      group_id: first, stage, after_ids: after, topic: p.topic ?? null });
    if (!first) { first = task.id; task.group_id = task.id; }
    curStage.push(task.id); if (stage === 0) starters.push(task.id);
    who.push(owner);
  }
  if (p.sug) { const s = S.sugs.find((x) => x.id === p.sug); if (s) s.task_id = first; }
  const due = p.sug ? null : parseDue(p.ask ?? p.text), startAt = routine || p.sug || p.ask ? null : parseStart(p.text), pages = parsePages(p.text) ?? 0;
  const group = S.tasks.filter((x) => x.group_id === first);
  for (const x of group) x.due_at = due;
  if (pages >= PROPOSE_PAGES && !routine) {
    const text = S.files.map((f) => f.text ?? "").join("\n"), dl = findDeadline(text);
    const plan = makePlan({ pages, steps: steps.length, cap: S.rules.daily_call_cap, used: S.callsToday, pct: S.rules.saver_at_pct, now: new Date(), askedDue: due, deadline: dl ? { at: dl.at, from: dl.line } : null, free: true });
    for (const x of group) { x.due_at = plan.due_at; x.plan_state = "proposed"; x.pages = pages; }
    S.tasks.find((x) => x.id === first)!.plan = plan;
    say(l.id, planWords(plan), "bot", first); setAct(l.id, "idle");
    later(30 * 60, () => acceptGroup(first!));
    return;
  }
  say(l.id, t.reply + (startAt ? tx("\n{0}에 시작하도록 예약했어요. 잊고 계셔도 그때 알아서 해요.", [when(startAt)]) : due ? tx("\n{0}까지 끝낼게요. 캘린더에도 넣어 뒀어요.", [when(due)]) : ""), "bot", first);
  if (startAt) { for (const id of starters) { S.tasks.find((x) => x.id === id)!.start_at = startAt; startLater(id); } setAct(l.id, "idle"); return; }
  log(tx("{0} 팀장이 {1}에게 일을 나눠 줬어요", [l.name, who.map((w) => `${w.name}(${w.field})`).join(" → ")]));
  setAct(l.id, "visiting", tx("{0}에게 지시서 전달", [who[0].name]), who[0].id);
  later(5, () => settle(l.id, "visiting"));
  starters.forEach((id, i) => later(2.5 + i * 0.5, () => workerRun(id)));
}

const groupOf = (id: string) => { const t = S.tasks.find((x) => x.id === id); return t ? S.tasks.filter((x) => x.id === id || (t.group_id && x.group_id === t.group_id)).sort((a, b) => (a.stage ?? 0) - (b.stage ?? 0)) : []; };
function startLater(id: string) {
  const t = S.tasks.find((x) => x.id === id); if (!t || t.status !== "queued") return;
  const ms = t.start_at ? new Date(t.start_at).getTime() - Date.now() : 0;
  if (ms > 0) later(Math.min(ms / 1000, 3600), () => startLater(id)); else { t.start_at = null; workerRun(id); }
}
const isReady = (x: Task) => !(x.after_ids ?? []).some((a) => S.tasks.find((y) => y.id === a)?.status !== "done");
function acceptGroup(id: string) {
  const g = groupOf(id).filter((x) => x.plan_state === "proposed" && x.status === "queued"); if (!g.length) return false;
  for (const x of g) x.plan_state = "accepted";
  tell(tx("네, 바로 시작할게요. {0}까지 끝내고 알려 드릴게요. 캘린더에서 진행 상황을 볼 수 있어요.", [when(g[0].due_at!)]), g[0].id);
  for (const x of g.filter(isReady)) later(1, () => workerRun(x.id));
  return true;
}

async function workerRun(taskId: string) {
  const task = S.tasks.find((x) => x.id === taskId);
  if (!task || ["done", "failed", "cancelled", "awaiting_approval"].includes(task.status) || task.plan_state === "proposed" || (task.start_at && new Date(task.start_at).getTime() > Date.now())) return;
  const owner = S.bots.find((x) => x.id === task.owner_bot_id)!;
  const w = wakeIfAway(owner);
  if (w) { later(w, () => workerRun(taskId)); return; }
  if (overCalls()) { Object.assign(task, { status: "failed", updated_at: now() }); setAct(owner.id, "idle"); tell(tx("{0} 오늘 AI 사용 한도에 닿아서 멈췄어요. 내일 이어서 하거나 한도를 늘려 주세요.", [quoted(task.title, "은/는")]), task.id, "system"); return; }
  if (S.sessions.filter((s) => s.status === "running").length >= 3) { later(4, () => workerRun(taskId)); return; }
  const version = S.delivs.filter((d) => d.task_id === task.id).length + 1;
  const label = `[${clean(owner.name)} - ${clean(task.project)} - ${clean(task.title)}${version > 1 ? ` v${version}` : ""}]`;
  const s: Sess = { id: uid(), task_id: task.id, manager_bot_id: owner.id, member_id: null, label, purpose: "author", status: "running",
    model: MODEL[task.model_tier], tokens_used: 0, token_budget: 60000, created_at: now(), events: [] };
  S.sessions.push(s);
  const ev = (content: string, type = "note") => s.events.push({ type, content, at: now() });
  Object.assign(task, { status: "in_progress", updated_at: now() });
  ev(tx("작업 시작 ({0} · 체험판이라 실제 호출 없음)", [s.model]), "start");
  const beforeIds = task.after_ids?.length ? task.after_ids : task.depends_on ? [task.depends_on] : [];
  const bs = beforeIds.map((id) => [...S.delivs].reverse().find((d) => d.task_id === id)).filter((d): d is NonNullable<typeof d> => !!d);
  const before = bs.length ? { title: bs.map((d) => d.title).join(", "), content: bs.map((d) => d.content).join("\n\n") } : undefined;
  if (before) ev(tx("앞 작업 결과 {0} 참고 자료로 받음", [quoted(before.title, "을/를")]));
  setAct(owner.id, "working", label);
  log(tx("{0} 작업 시작", [label]));
  const mems = recall(memQuery(task), 6, true);
  if (mems.length) ev(tx("회사 기억 {0}개를 참고함", [mems.length]));
  const code = isCodeField(owner.field);
  for (const [ms, msg, tok] of [[1400, "작업 지시서 읽는 중", 300], [1800, code ? "코드와 테스트 쓰는 중" : "자료 정리하고 초안 쓰는 중", 1200], [2200, code ? "실행 명령 정리 중" : "표와 다음 단계 정리 중", 2400]] as const) {
    await wait(ms); if (s.status !== "running") return; ev(msg); s.tokens_used = tok;
  }
  spend(owner);
  // 넘기기: 내 분야가 아니면 알맞은 팀원에게 (한 작업에 최대 2번 — 진짜 앱은 DB가 막는다)
  const team = members();
  const ho = S.handoffs.filter((h) => h.task_id === task.id).length < 2 ? mockHandoff(owner as never, task, team as never) : null;
  const to = ho ? team.find((x) => x.name === ho.to && x.id !== owner.id) : undefined;
  if (ho && to) {
    S.handoffs.push({ task_id: task.id, from: owner.id, to: to.id, reason: ho.reason });
    s.status = "completed"; ev(tx("{0}에게 넘김: {1}", [to.name, ho.reason]), "handoff");
    Object.assign(task, { owner_bot_id: to.id, status: "queued", updated_at: now() });
    setAct(owner.id, "visiting", tx("{0}에게 일 넘기는 중", [to.name]), to.id); later(5, () => settle(owner.id, "visiting"));
    tell(tx("{0} {1} {2}에게 넘겼어요. {3}", [josa(owner.name, "이/가"), quoted(task.title, "을/를"), to.name, ho.reason]), chainHead(task.id));
    log(tx("{0} → {1} 넘기기: \"{2}\"", [owner.name, to.name, task.title]));
    later(2.5, () => workerRun(task.id));
    return;
  }
  const notes = mems.map((x) => x.content);
  const fnames = S.files.map((f) => f.name);
  if (fnames.length) ev(tx("참고 파일 {0}개를 읽음", [fnames.length]));
  const tf = !code && owner.template_file_id ? S.files.find((f) => f.id === owner.template_file_id) : undefined;
  const tpl = code ? null : tf?.text ? { name: tf.name, text: tf.text } : owner.doc_template ? { name: "", text: owner.doc_template } : null;
  if (tpl) ev(tpl.name ? tx("문서 양식 {0} 따라 씀", [quoted(tpl.name, "을/를")]) : tx("정해 둔 문서 양식을 따라 씀"));
  let body = (code ? mockCode(task, version, notes, fnames) : tpl ? mockFromTemplate(task, version, tpl.text) : mockDeliverable({ ...task, feedback: task.feedback }, version, notes, fnames)) + (before ? `\n\n---\n_참고한 앞 작업: ${before.title}_` : "");
  const parsed = code ? parseCode(body) : { files: [], command: null };
  let run: SandboxResult | null = null;
  if (parsed.command) {
    setAct(owner.id, "working", tx("샌드박스에서 코드 실행 중"));
    ev(tx("1회용 샌드박스에서 코드 실행 중 (인터넷 없음)"));
    await wait(1800);
    run = demoRun(task, version);
    body += resultMd(parsed.command, run) + `\n> ${tx("체험판이라 실제 컨테이너 대신 같은 코드의 실행 결과를 예시로 보여 줘요. 진짜 앱은 Docker 1회용 컨테이너에서 실제로 돌려요.")}\n`;
    ev(tx("샌드박스 실행: {0} · {1}초", [run.exit_code === 0 ? tx("통과") : tx("실패({0})", [run.exit_code]), (run.duration_ms / 1000).toFixed(1)]), "sandbox");
  }
  if (s.status !== "running") return; // 그사이 취소함
  const d: Deliv = { id: uid(), task_id: task.id, title: `${task.title} v${version}`, content: body, version, created_at: now() };
  S.delivs.unshift(d);
  if (run) S.runs.unshift({ task_id: task.id, deliv_id: d.id, exit_code: run.exit_code, timed_out: run.timed_out, error: run.error ?? null, ms: run.duration_ms, stderr: run.stderr, stdout: run.stdout,
    id: uid(), command: parsed.command ?? "", files: (run.files ?? []).map((f) => ({ path: (f as { path: string }).path })), at: now(), version });
  s.status = "completed";
  ev(tx("산출물 v{0} 완성 ({1} 토큰)", [version, s.tokens_used.toLocaleString()]), "artifact");
  Object.assign(task, { status: "in_review", updated_at: now() });
  setAct(owner.id, "idle");
  later(1, () => reviewRun(task.id, d.id, s.id));
}

function pickReviewer(team: Bot[], l: Bot | null, ownerId: string) {
  const others = team.filter((b) => b.id !== ownerId);
  return others.find((b) => CHECKER_RE.test(`${b.field ?? ""} ${b.title}`)) ?? others.find(isReviewer) ?? others.find((b) => b.model_tier === "reasoning") ?? others[0] ?? (l && l.id !== ownerId ? l : null);
}

async function reviewRun(taskId: string, delivId: string, authorSession: string) {
  const task = S.tasks.find((x) => x.id === taskId); if (!task || task.status !== "in_review") return;
  const owner = S.bots.find((x) => x.id === task.owner_bot_id)!;
  const l = lead();
  const forced = task.reviewer_bot_id ? [...members(), ...(l ? [l] : [])].find((b) => b.id === task.reviewer_bot_id && b.id !== owner.id) : undefined;
  const reviewer = forced ?? pickReviewer(members(), l, owner.id);
  const d = S.delivs.find((x) => x.id === delivId)!;
  let verdict: { verdict: "pass" | "revise"; summary: string; issues: string[] };
  if (!reviewer) verdict = { verdict: "pass", summary: tx("확인할 다른 사람이 없어 만든 팀원 확인으로 대신했어요."), issues: [] };
  else {
    const w = wakeIfAway(reviewer); if (w) await wait(w * 1000);
    setAct(reviewer.id, "visiting", tx("{0}에게 결과물 받으러 가는 중", [owner.name]), owner.id);
    task.reviewer_bot_id = reviewer.id;
    await wait(3000);
    if (S.tasks.find((x) => x.id === taskId)?.status !== "in_review") { setAct(reviewer.id, "idle"); return; }
    const label = `[${clean(reviewer.name)} - ${clean(task.project)} - ${clean(task.title)} ${tx("검수")}]`;
    const s: Sess = { id: uid(), task_id: task.id, manager_bot_id: reviewer.id, member_id: null, label, purpose: "review", status: "running",
      model: MODEL[reviewer.model_tier === "light" ? "coding" : reviewer.model_tier], tokens_used: 0, token_budget: 30000, created_at: now(),
      events: [{ type: "start", content: tx("독립 검수 시작 — 만든 세션({0})과 분리된 새 세션", [authorSession.slice(-4)]), at: now() }] };
    S.sessions.push(s);
    setAct(reviewer.id, "working", label);
    log(tx("{0} 확인 시작", [label]));
    await wait(2000); s.events.push({ type: "note", content: tx("지시서의 완료 기준과 비교 중"), at: now() }); s.tokens_used = 900;
    await wait(2200);
    if (s.status !== "running") return; // 그사이 취소함
    verdict = mockReview(task, d.version);
    // 규칙: 실행해서 실패한 코드는 통과시킬 수 없다 (검수자 판단과 관계없이)
    const run = S.runs.find((x) => x.deliv_id === d.id);
    if (run && !run.error && (run.timed_out || run.exit_code !== 0)) {
      const why = (run.stderr || run.stdout).split("\n").filter((x) => x.trim()).slice(0, 3).join(" / ").slice(0, 240);
      verdict = { verdict: "revise", summary: tx("코드를 실행해 보니 테스트가 실패했어요."), issues: [tx("실행 테스트 실패: {0}", [why || tx("종료 코드 {0}", [run.exit_code])])] };
    } else if (run && !run.error && verdict.verdict === "pass") verdict = { ...verdict, summary: tx("{0} 코드도 샌드박스에서 실행해 통과했어요.", [verdict.summary]) };
    s.status = "completed"; s.tokens_used = 1600; spend(reviewer);
    s.events.push({ type: "review", content: tx("{0}: {1}{2}", [verdict.verdict === "pass" ? "통과" : "수정 필요", verdict.summary, verdict.issues.length ? " / " + verdict.issues.join(", ") : ""]), at: now() });
    setAct(reviewer.id, "idle");
  }
  task.review_note = verdict.verdict === "pass" ? verdict.summary : `${verdict.summary} ${verdict.issues.join(", ")}`;
  if (verdict.verdict === "revise") {
    const max = S.rules.max_round_trips;
    if (task.round_trips + 1 > max) {
      Object.assign(task, { status: "failed", updated_at: now() });
      tell(tx("{0} 고치기 {1}번을 넘어 멈췄어요. 끝없이 반복하지 않도록 정한 규칙이에요. 지시를 조금 바꿔서 다시 말씀해 주세요.", [quoted(task.title, "이/가"), max]), task.id);
      return;
    }
    Object.assign(task, { round_trips: task.round_trips + 1, feedback: verdict.issues.map((i) => `- ${i}`).join("\n"), status: "queued", updated_at: now() });
    log(tx("{0} 의견 반영해서 {1} 다시 만들어요 (고치기 {2}/{3})", [reviewer?.name ?? "확인", josa(owner.name, "이/가"), task.round_trips, max]));
    later(2, () => workerRun(task.id));
    return;
  }
  const checker = reviewer ? tx("{0} 확인했어요", [josa(reviewer.name, "이/가")]) : tx("확인을 마쳤어요");
  if (task.approval_kind) {
    S.approvals.push({ id: uid(), kind: task.approval_kind, summary: task.approval_summary ?? task.title, created_at: now(), task_id: task.id,
      requested_by: l?.id ?? owner.id, status: "pending", decision_note: null,
      payload: { deliverableId: d.id, review: verdict.summary, reviewer: reviewer?.name ?? null, maker: owner.name } });
    Object.assign(task, { status: "awaiting_approval", updated_at: now() });
    setAct(owner.id, "awaiting_approval", task.approval_summary ?? task.title);
    tell(tx("{0} 만들고 {1}. {2} 되돌릴 수 없는 일이라 결재를 부탁드려요.", [josa(owner.name, "이/가"), checker, quoted(task.approval_summary ?? task.title, "은/는")]), task.id);
    log(tx("결재 요청: {0}", [tx(LABEL[task.approval_kind] ?? task.approval_kind)]));
  } else {
    Object.assign(task, { status: "done", updated_at: now() });
    if (!S.tasks.some((x) => x.depends_on === task.id || x.after_ids?.includes(task.id)) && !(task.group_id && S.tasks.some((x) => x.group_id === task.group_id && x.id !== task.id && x.status !== "done"))) tell(tx("\"{0}\" 완료했어요. {1} 만들고 {2}.", [task.title, josa(owner.name, "이/가"), checker]), chainHead(task.id));
    log(tx("\"{0}\" 완료", [task.title]));
    finishTask(task);
  }
}
/** 대화방 카드는 첫 단계 id에 붙어 있다 */
function chainHead(id: string) { const g = S.tasks.find((x) => x.id === id)?.group_id; if (g) return g; let t = S.tasks.find((x) => x.id === id); while (t?.depends_on) { const p = S.tasks.find((x) => x.id === t!.depends_on); if (!p) break; t = p; } return t?.id ?? id; }

async function approvalAfter(a: Appr) {
  if (a.kind === "bot_termination") {
    const target = S.bots.find((b) => b.id === a.payload.botId);
    const at = atlas(); if (at) setAct(at.id, "idle");
    if (!target) return;
    if (a.status === "approved") {
      setAct(target.id, "leaving", tx("그동안 고마웠어요"));
      tell(tx("인사팀: {0} 님을 팀에서 내보냈어요.", [target.name]), null, "system");
      later(5, () => { target.status = "retired"; target.activity = "offline"; refreshSouls(); });
    } else tell(tx("인사팀: {0} 님은 계속 함께 일해요.", [target.name]), null, "system");
    return;
  }
  const task = S.tasks.find((t) => t.id === a.task_id); if (!task || task.status !== "awaiting_approval") return;
  remember(tx("결재 {0}: {1}{2}", [a.status === "approved" ? tx("승인") : tx("반려"), a.summary, a.decision_note ? tx(" (대표 의견: {0})", [a.decision_note]) : ""]), "decision", "system", task.id);
  const doer = S.bots.find((b) => b.id === task.owner_bot_id) ?? lead();
  if (!doer) return;
  if (a.status === "approved") {
    setAct(doer.id, "working", tx("{0} 중", [LABEL[a.kind] ?? "실행"]));
    await wait(2500);
    Object.assign(task, { status: "done", updated_at: now() });
    setAct(doer.id, "idle");
    tell(tx("\"{0}\" 완료했어요. 결재해 주신 \"{1}\"까지 {2} 마쳤어요. (체험판이라 실제 배포·발송 대신 기록만 남겨요)", [task.title, a.summary, josa(doer.name, "이/가")]), chainHead(task.id));
    log(tx("결재 승인 → \"{0}\" 완료", [task.title]));
    finishTask(task);
    return;
  }
  setAct(doer.id, "idle");
  if (!a.decision_note || task.round_trips + 1 > S.rules.max_round_trips) {
    Object.assign(task, { status: "failed", updated_at: now() });
    tell(tx("반려 알겠습니다. {0} 여기서 멈출게요.", [quoted(task.title, "은/는")]), chainHead(task.id));
    return;
  }
  Object.assign(task, { round_trips: task.round_trips + 1, feedback: `- ${a.decision_note}`, status: "queued", updated_at: now() });
  tell(tx("말씀하신 대로 고쳐서 다시 올릴게요: \"{0}\"", [a.decision_note]), chainHead(task.id));
  later(2, () => workerRun(task.id));
}

function finishTask(task: Task) {
  const last = S.delivs.find((d) => d.task_id === task.id);
  const line = last ? firstLine(last.content).replace(/^요청:.*$/, "") : "";
  remember(tx("{0} ({1} 완료){2}", [task.title, S.bots.find((b) => b.id === task.owner_bot_id)?.name ?? "팀원", line ? `: ${line}` : ""]), "result", "system", task.id);
  setAct(task.owner_bot_id, "visiting", tx("📣 \"{0}\" 보고드려요", [task.title.slice(0, 18)]));
  later(6, () => settle(task.owner_bot_id, "visiting"));
  const ready = (x: Task) => !(x.after_ids ?? []).some((id) => S.tasks.find((y) => y.id === id)?.status !== "done");
  for (const n of S.tasks.filter((x) => (x.depends_on === task.id || x.after_ids?.includes(task.id)) && x.dispatched && x.status === "queued" && ready(x))) {
    log(tx("앞 작업이 끝나서 {0} 이어서 시작해요", [quoted(n.title, "을/를")]));
    later(3, () => workerRun(n.id));
  }
  // 제안에서 시작한 일이 끝났으면 다음 일을 이어서 제안하고, 몇 가지를 끝낼 때마다 전체를 점검한다
  const list = sugRows(), i = list.findIndex((s) => s.state === "done" && s.task_id === (task.group_id ?? task.id)), g = S.guide;
  const more = i >= 0 ? list.slice(i + 1).find((s) => s.state === "open") ?? list.find((s) => s.state === "open") : undefined;
  if (g && g.auto !== false && ((i >= 0 && !more) || doneCount() - (g.checked_done ?? 0) >= CHECK_EVERY)) pend(5, () => guideReview(false));
  else if (more) tell(tx("다음은 이 일을 추천해요: \"{0}\"", [more.title]) + (more.why ? `\n${more.why}` : ""), null, "bot", { type: "next", id: more.id });
}
function startTask(id: string) {
  const t = S.tasks.find((x) => x.id === id); if (!t) return "missing";
  t.dispatched = true; t.updated_at = now();
  const dep = t.depends_on ? S.tasks.find((x) => x.id === t.depends_on) : undefined;
  if ((dep && dep.status !== "done") || (t.after_ids ?? []).some((a) => S.tasks.find((y) => y.id === a)?.status !== "done")) return "waiting";
  later(0, () => workerRun(id));
  return "started";
}
function newTask(p: Partial<Task> & { owner_bot_id: string; title: string }): Task {
  const t: Task = { id: uid(), status: "queued", round_trips: 0, created_at: now(), updated_at: now(), project: "일반", brief: `목표: ${p.title}\n완료 기준: 바로 검토할 수 있는 초안 1부`,
    model_tier: "coding", approval_kind: null, approval_summary: null, feedback: null, dispatched: true, depends_on: null, reviewer_bot_id: null, review_note: null, source: "board", ...p };
  S.tasks.unshift(t); return t;
}

// 회의: 팀원들이 차례로 발언 → 끼어들기 가능 → 회의록 + 후속 할 일('시작 대기') → 팀장이 대화방에 보고
async function meetingRun(id: string) {
  const m = S.meetings.find((x) => x.id === id);
  if (!m || m.status !== "running") return;
  const bs = m.bot_ids.map(bot).filter(Boolean) as Bot[];
  if (bs.length < 2) { m.status = "cancelled"; return; }
  const total = bs.length * m.rounds;
  const add = (l: Omit<Line, "at">) => m.transcript.push({ ...l, at: now() });
  if (m.turn === 0 && !m.transcript.some((l) => l.who === "system")) {
    bs.forEach((b) => setAct(b.id, "meeting", tx("회의: {0}", [m.topic.slice(0, 20)])));
    log(tx("회의 시작: \"{0}\" ({1})", [m.topic, bs.map((b) => b.name).join(", ")]));
    add({ who: "system", name: tx("진행"), text: tx("회의를 시작해요. 주제: {0}{1} / 한 사람당 {2}번 말해요.", [m.topic, m.goal ? tx(" / 목표: {0}", [m.goal]) : "", m.rounds]) });
    later(3, () => meetingRun(id));
    return;
  }
  const owed = m.transcript[m.transcript.length - 1]?.who === "user";
  if (m.turn < total || owed) {
    const speaker = bs[m.turn % bs.length];
    const len = m.transcript.length;
    await wait(1300);
    if (m.status !== "running") return;
    if (m.transcript.length !== len) { later(0.2, () => meetingRun(id)); return; }
    const last = m.transcript[len - 1];
    add({ who: "bot", name: speaker.name, text: mockMeetingLine({ name: speaker.name, title: speaker.field ?? speaker.title }, m.topic, Math.floor(m.turn / bs.length), speaker.id === m.critic_id, last?.who === "user" ? last.text : null) });
    m.turn++; spend(speaker);
    later(0.5, () => meetingRun(id));
    return;
  }
  m.status = "summarizing";
  await wait(1500);
  const critic = bs.find((b) => b.id === m.critic_id)?.name ?? null;
  const sum = mockMeetingSummary(m.topic, m.goal, bs.map((b) => ({ name: b.name, title: b.field ?? b.title })), critic);
  const md = `# ${tx("회의록")} — ${m.topic}\n\n> ${sum.summary}\n\n## ${tx("결정사항")}\n${sum.decisions.map((d) => `- ${d}`).join("\n")}\n\n## ${tx("할 일 (작업 탭 '시작 대기')")}\n${sum.followups.map((f) => `- **${f.owner}**: ${f.title}`).join("\n")}\n\n## ${tx("대화 기록")}\n${m.transcript.map((l) => `- **${l.name}**: ${l.text}`).join("\n")}\n`;
  const l = lead();
  const minutes = newTask({ owner_bot_id: l?.id ?? bs[0].id, title: tx("회의록: {0}", [m.topic]).slice(0, 40), status: "done", project: "회의", source: "meeting" });
  S.delivs.unshift({ id: uid(), task_id: minutes.id, title: tx("회의록: {0}", [m.topic]).slice(0, 60), content: md, version: 1, created_at: now() });
  let made = 0;
  for (const f of sum.followups.slice(0, 4)) {
    const owner = bs.find((b) => b.name === f.owner.trim()) ?? bs[made % bs.length];
    newTask({ owner_bot_id: owner.id, title: f.title.slice(0, 40), brief: f.brief, model_tier: owner.model_tier, project: "회의", dispatched: false, source: "meeting" });
    made++;
  }
  Object.assign(m, { status: "done", summary: sum, task_id: minutes.id });
  remember(tx("회의 \"{0}\" 결정: {1}", [m.topic, sum.decisions.join(" / ")]), "decision", "system", minutes.id);
  bs.forEach((b) => setAct(b.id, "idle"));
  tell(tx("회의 {0} 끝났어요. {1}\n결정: {2}{3}", [quoted(m.topic, "이/가"), sum.summary, sum.decisions.join(" / "), made ? tx("\n할 일 {0}개를 '시작 대기'에 올려 뒀어요. 작업 탭에서 시작할 수 있어요.", [made]) : ""]), minutes.id);
  log(tx("회의 끝: \"{0}\" — 후속 할 일 {1}개", [m.topic, made]));
}

function routineRun(r: Routine) {
  const l = lead(); if (!l) return;
  r.last_run_at = now();
  say(l.id, tx("반복 업무: {0}", [r.text]), "system");
  log(tx("반복 업무 시작: \"{0}\"", [r.text]));
  later(0.5, () => managerHandle({ text: r.text, source: "routine" }));
}
setInterval(() => {
  for (const r of S.routines) {
    if (!r.enabled) continue;
    const last = new Date(r.last_run_at ?? Date.now() - 60000);
    if (occurrences({ days: r.days, at: r.at_time, monthDay: r.month_day }, last, new Date(), 1).length) { r.last_run_at = now(); routineRun(r); }
  }
}, 20000);

function hrReport() {
  const cap = S.rules.daily_call_cap;
  const pct = cap ? Math.round((S.callsToday / cap) * 100) : 0;
  return {
    calls: S.callsToday, cap, pct, offMinutes: S.rules.auto_offduty_minutes, coins: 0, tokens: S.sessions.reduce((a, s) => a + s.tokens_used, 0),
    ai: S.ai.filter((x) => x.enabled).length, saver: !!cap && pct >= S.rules.saver_at_pct, capped: !!cap && S.callsToday >= cap,
    people: S.bots.filter((b) => b.status === "active" && b.role !== "hr").map((b) => ({ id: b.id, name: b.name, field: b.field, role: b.role, activity: b.activity, calls: b.calls })),
  };
}

const GUIDED = (): Org => ({ ...trOrg(presetFor(S.tenant.kind, topicOf(), S.guide?.scope)), org_name: S.tenant.name });
const PRESET = (kind: Kind, name?: string): Org => ({ ...trOrg(structuredClone(PRESETS[kind])), ...(name ? { org_name: name } : {}) });

// ───────── API 흉내 ─────────
function demoProject() {
  const l = lead();
  return { id: "demo", name: S.tenant.name, kind: S.tenant.kind, goal: S.goal, created_at: now(), last_activity: now(), current: true, ready: !!l, lead: l?.name ?? null, lead_avatar: l?.avatar ?? null,
    members: S.bots.filter((x) => x.role === "member" && x.status === "active").length, open_tasks: S.tasks.filter((t) => ["queued", "in_progress", "in_review", "awaiting_approval"].includes(t.status)).length,
    done_tasks: S.tasks.filter((t) => t.status === "done").length, approvals: S.approvals.filter((a) => a.status === "pending").length };
}
type Body = Record<string, unknown>;
function route(method: string, path: string, q: URLSearchParams, b: Body): unknown {
  const m = (re: RegExp) => path.match(re);
  let r: RegExpMatchArray | null;
  if (path === "/api/health") return { ok: true, db: true, stuck_jobs: 0, version: "1.0.1-demo", sandbox: "demo" };
  // 계정 (체험판: 이 브라우저 안에서만)
  if (path === "/api/auth/signup") {
    if (!/^\S+@\S+\.\S+$/.test(String(b.email ?? ""))) throw new HttpErr(400, "입력한 내용을 다시 확인해 주세요.");
    if (String(b.password ?? "").length < 8) throw new HttpErr(400, "입력한 내용을 다시 확인해 주세요.");
    S.user = { email: String(b.email), name: String(b.name ?? "대표") }; return { ok: true };
  }
  if (path === "/api/auth/login") {
    if (!String(b.email ?? "").includes("@") || !b.password) throw new HttpErr(401, "이메일 또는 비밀번호가 맞지 않아요.");
    S.user = S.user ?? { email: String(b.email), name: "대표" }; return { ok: true };
  }
  if (path === "/api/auth/logout") { S.user = null; return { ok: true }; }
  if (path === "/api/me") {
    if (method === "DELETE") { S = fresh(); return { ok: true, deleted_workspaces: 1 }; }
    if (!S.user) return { user: null, local: false };
    return { user: S.user, local: false, workspace: S.workspace ? { id: "demo", name: S.tenant.name, kind: S.tenant.kind, goal: S.goal, ready: !!lead() } : null };
  }
  if (!S.user) throw new HttpErr(401, "로그인이 필요해요.");
  if (path === "/api/workspace") { const created = !S.workspace; S.workspace = true; return { ok: true, created }; }

  if (path === "/api/onboarding") {
    S.tenant = { name: String(b.name), kind: b.kind as Kind }; S.goal = String(b.goal ?? ""); S.asked = 1; S.qa = [];
    const field = b.field ? String(b.field) : undefined, scope = Array.isArray(b.scope) && b.scope.length ? AREAS[S.tenant.kind].map((a) => a.id).filter((id) => (b.scope as string[]).includes(id)) : undefined;
    S.guide = { ...bookGuide(S.tenant.kind, `${field ?? ""} ${S.goal} ${S.tenant.name}`), field, scope };
    const q0 = S.guide.asks[0]; S.qa.push(q0.q);
    return { sessionId: "00000000-0000-4000-8000-000000000001", question: q0.q, choices: q0.c, why: q0.why, pick: q0.pick, summary: S.guide.summary, asked: 1, mock: !S.ai.some((x) => x.enabled) };
  }
  if (path === "/api/onboarding/answer") {
    const next = S.guide?.asks[S.asked];
    S.qa[S.qa.length - 1] = `- ${S.qa.at(-1)} → ${String(b.text)}`;
    if (next) { S.asked++; S.qa.push(next.q); return { question: next.q, choices: next.c, why: next.why, pick: next.pick, asked: S.asked, org: null, mock: true }; }
    return { question: null, choices: [], org: GUIDED(), mock: true };
  }
  if (path === "/api/onboarding/preset") return { org: GUIDED() };
  if (path === "/api/onboarding/approve") {
    const org = b.org as Org;
    const names = [org.lead.name, ...org.members.map((x) => x.name)].map((x) => x.trim());
    if (names.includes("아틀라스")) throw new HttpErr(400, "‘아틀라스’는 인사팀 이름이라 쓸 수 없어요.");
    if (new Set(names).size !== names.length) throw new HttpErr(400, "이름이 겹치는 사람이 있어요.");
    if (org.members.length < 2 || org.members.length > 8) throw new HttpErr(400, "팀원은 2~8명이에요.");
    if (b.rules) S.rules = { ...S.rules, ...(b.rules as object) };
    S.workspace = true; applyOrg(org);
    if (S.guide) S.guide.answers = S.qa.filter((x) => x.startsWith("- ")).join("\n") || undefined;
    S.sugs = []; S.checks = []; S.metrics = []; pend(3, () => guidePlan()); return { ok: true };
  }

  // 프로젝트 목록 (체험판은 프로젝트 하나만)
  if (path === "/api/projects") {
    if (method === "POST") { if (lead()) throw new HttpErr(400, "체험판에서는 프로젝트를 하나만 만들 수 있어요. 진짜 앱에서는 여러 개를 만들 수 있어요."); S.workspace = true; return { id: "demo" }; }
    return { projects: S.workspace ? [demoProject()] : [] };
  }
  if (path === "/api/projects/demo") {
    if (method === "PATCH") { if (b.name) S.tenant.name = String(b.name); if (b.goal) S.goal = String(b.goal); return { ok: true }; }
    if (method === "DELETE") { const user = S.user; S = { ...fresh(), user }; return { ok: true }; }
    return { ...demoProject(),
      team: S.bots.filter((x) => x.status === "active" && !x.is_system).sort((a, c) => a.desk - c.desk),
      tasks: S.tasks.filter((t) => ["queued", "in_progress", "in_review", "awaiting_approval"].includes(t.status)).slice(0, 5).map((t) => ({ id: t.id, title: t.title, status: t.status, owner: S.bots.find((x) => x.id === t.owner_bot_id)?.name ?? "" })),
      results: S.tasks.filter((t) => t.status === "done").sort((a, c) => c.updated_at.localeCompare(a.updated_at)).flatMap((t) => { const d = S.delivs.find((x) => x.task_id === t.id); return d ? [{ id: d.id, title: t.title, owner: S.bots.find((x) => x.id === t.owner_bot_id)?.name ?? "", updated_at: t.updated_at }] : []; }).slice(0, 5),
      files: S.files.length, routines: S.routines.length };
  }
  if (path === "/api/projects/demo/open") return { ok: true };
  if (path === "/api/projects/demo/reset") {
    const f = fresh();
    S = { ...f, user: S.user, workspace: true, tenant: S.tenant, goal: S.goal, ai: S.ai, design: S.design, files: S.files, profile: S.profile, rules: S.rules, guide: S.guide, sugs: S.sugs.map((s) => ({ ...s, task_id: null, started: 0, hidden: false })), checks: S.checks.map((c) => ({ ...c, state: "open" as const })), metrics: S.metrics.map((x) => ({ ...x, entries: [] })), bots: S.bots.map((x) => ({ ...x, activity: x.activity === "offline" ? "offline" : "idle", activity_label: null, activity_target: null })) };
    return { ok: true };
  }

  if (path === "/api/office/state") {
    const l = lead();
    const vis = S.bots.filter((x) => x.status === "active" || x.activity !== "offline").sort((a, c) => a.desk - c.desk);
    const tasks = [...S.tasks].sort((a, c) => c.updated_at.localeCompare(a.updated_at)).slice(0, 120).map((t) => {
      const dep = t.depends_on ? S.tasks.find((x) => x.id === t.depends_on) : undefined;
      const o = S.bots.find((x) => x.id === t.owner_bot_id);
      const run = [...S.sessions].reverse().find((x) => x.task_id === t.id && x.status === "running");
      return { id: t.id, title: t.title, status: t.status, round_trips: t.round_trips, updated_at: t.updated_at, created_at: t.created_at,
        owner: o?.name ?? "", owner_id: t.owner_bot_id, owner_field: o?.field ?? null, project: t.project, dispatched: t.dispatched,
        depends_on: t.depends_on, depends_title: dep?.title ?? null, depends_status: dep?.status ?? null, source: t.source,
        group_id: t.group_id ?? null, stage: t.stage ?? 0, due_at: t.due_at ?? null, start_at: t.start_at ?? null, resume_at: null, pages: t.pages ?? 0, plan_state: t.plan_state ?? null, plan: t.plan ?? null, sections: null, waiting: (t.after_ids ?? []).some((a) => S.tasks.find((y) => y.id === a)?.status !== "done"),
        reviewer: S.bots.find((x) => x.id === t.reviewer_bot_id)?.name ?? null, approval_kind: t.approval_kind, review_note: t.review_note,
        deliverable_id: S.delivs.find((d) => d.task_id === t.id)?.id ?? null, running: run ? (run.purpose === "review" ? "review" : "author") : null,
        handoffs: S.handoffs.filter((h) => h.task_id === t.id).length,
        run: (() => { const x = S.runs.find((y) => y.task_id === t.id); return x ? { exit_code: x.exit_code, timed_out: x.timed_out, error: x.error, ms: x.ms } : null; })() };
    });
    return {
      tenant: { id: "demo", office_design: S.design, goal: S.goal, name: S.tenant.name, kind: S.tenant.kind, plan: "무료", max_members: 8 }, wallet: { balance: 5000 }, lead: l?.id ?? null,
      bots: vis, sessions: S.sessions.filter((x) => x.status === "running"), tasks,
      approvals: S.approvals.filter((a) => a.status === "pending").map((a) => ({ ...a, requester: S.bots.find((x) => x.id === a.requested_by)?.name ?? "", requester_id: a.requested_by })),
      meeting: (() => { const x = [...S.meetings].reverse().find((y) => ["running", "paused", "summarizing"].includes(y.status)); return x ? { id: x.id, topic: x.topic, status: x.status } : null; })(),
      stats: { tasks: S.tasks.filter((t) => t.source !== "meeting").length, decided: S.approvals.filter((a) => a.status !== "pending").length,
        meetings: S.meetings.filter((x) => x.status === "done").length, routines: S.routines.length, profile: !!S.profile.name, ai: S.ai.filter((x) => x.enabled).length },
      feed: S.feed, hr: { cap: S.rules.daily_call_cap, calls: S.callsToday }, mock: true, now: now(), sandbox: true,
    };
  }
  // 로드맵과 제안
  if (path === "/api/suggestions") {
    if (method === "GET") return { ...roadmap(), know: S.guide?.know ?? [], sources: S.guide?.sources ?? [], auto: S.guide?.auto !== false, pending: S.pending };
    if (b.auto !== undefined) { if (S.guide) S.guide.auto = !!b.auto; }
    else if (Array.isArray(b.start)) {
      const list = sugRows().filter((x) => (b.start as string[]).includes(x.id) && x.state === "open"); if (!list.length) throw new HttpErr(409, "이미 하고 있는 일이에요.");
      for (const x of list) startStep(x.id, x.request);
    } else pend(2, b.week || b.check ? () => guideReview(!!b.week) : () => guidePlan(true));
    return { ok: true };
  }
  if ((r = m(/^\/api\/suggestions\/([^/]+)$/))) {
    const s = sugRows().find((x) => x.id === r![1]); if (!s) throw new HttpErr(404, "제안을 찾을 수 없어요.");
    if (method === "DELETE") { S.sugs.find((x) => x.id === s.id)!.hidden = true; return { ok: true }; }
    if (s.state === "doing") throw new HttpErr(409, "이미 하고 있는 일이에요.");
    startStep(s.id, String(b.text ?? s.request)); return { ok: true };
  }
  if (path === "/api/checks") {
    if (S.checks.some((c) => c.title === String(b.title))) throw new HttpErr(409, "이미 있는 항목이에요.");
    S.checks.push({ id: uid(), title: String(b.title), why: "", stage: String(b.stage ?? ""), must: false, where_to: "", url: "", state: "open" }); return { ok: true };
  }
  if ((r = m(/^\/api\/(checks|metrics)\/([^/]+)$/))) {
    const c = S.checks.find((x) => x.id === r![2]), x = roadmap().metrics.find((y) => y.id === r![2]), own = S.metrics.find((y) => y.id === r![2]);
    if (c && method === "PATCH") { c.state = b.state as CheckRow["state"]; return { ok: true }; }
    if (own && method === "DELETE") { S.metrics = S.metrics.filter((y) => y !== own); return { ok: true }; }
    if (own && method === "PATCH") {
      if (b.target !== undefined) own.target = b.target as number | null;
      if (b.due !== undefined) own.due = (b.due as string) || null;
      if (b.value !== undefined) { const at = String(b.at ?? today()); own.entries = [...own.entries.filter((e) => e.at !== at), { at, value: Number(b.value) }].sort((p1, p2) => p1.at.localeCompare(p2.at)); }
      return { ok: true };
    }
    const phase = roadmap().stages.find((y) => y.now)?.name ?? "", step = c ? { title: tx("{0} 준비", [c.title]), why: c.why, request: checkAsk(c), phase } : x ? { ...metricStep(x), phase } : null;
    if (!step) throw new HttpErr(404, "제안을 찾을 수 없어요.");
    const old = sugRows().find((y) => y.title === step.title && y.state !== "done"); if (old?.state === "doing") throw new HttpErr(409, "이미 하고 있는 일이에요.");
    startStep(old?.id ?? addStep(step), step.request); return { ok: true };
  }
  if (path === "/api/metrics") {
    if (S.metrics.some((x) => x.name === String(b.name))) throw new HttpErr(409, "이미 있는 항목이에요.");
    S.metrics.push({ id: uid(), name: String(b.name), unit: String(b.unit ?? ""), better: b.better === "down" ? "down" : "up", every: b.every === "month" ? "month" : "week", target: null, due: null, guide: "", low: "", entries: [] }); return { ok: true };
  }
  // 결과물 보관함
  if (path === "/api/library") {
    const qq = (q.get("q") ?? "").trim().toLowerCase();
    return { items: S.tasks.filter((t) => t.status !== "cancelled").flatMap((t) => {
      const d = S.delivs.find((x) => x.task_id === t.id), o = S.bots.find((x) => x.id === t.owner_bot_id), group = t.group_id ?? t.id;
      if (!d || (qq && !`${t.title} ${d.content} ${o?.name ?? ""} ${t.project}`.toLowerCase().includes(qq))) return [];
      return [{ id: d.id, task_id: t.id, title: t.title, version: d.version, created_at: d.created_at, status: t.status, starred: !!t.starred, group_id: group, owner: o?.name ?? "", field: o?.field ?? null, avatar: o?.avatar ?? 0, project: t.project,
        request: requestTitle(S.tasks.find((x) => x.id === group)?.title ?? null), kind: libKind({ content: d.content, field: o?.field ?? null, title: t.title, source: t.source }), snippet: snippetOf(d.content), chars: d.content.length }];
    }).sort((x, y) => y.created_at.localeCompare(x.created_at)) };
  }
  if ((r = m(/^\/api\/library\/([^/]+)$/))) { const t = S.tasks.find((x) => x.id === r![1]); if (!t) throw new HttpErr(404, "결과물을 찾을 수 없어요."); t.starred = !!b.starred; return { ok: true }; }
  // 플러그인: 체험판은 모양만 보여 주고 바깥과 연결하지 않는다
  if (path === "/api/plugins" && method === "GET") return { local: false, redirect: "", plugins: [] };
  if (path === "/api/plugins/search") return { items: [], offline: true };
  if (path.startsWith("/api/plugins")) throw new HttpErr(400, "체험판에서는 플러그인을 실제로 연결하지 않아요. 진짜 앱에서 해 보세요.");
  if (path === "/api/ai/catalog") return searchBundled(String(q.get("q") ?? ""));
  if (path === "/api/memory") {
    if (method === "GET") {
      const qq = (q.get("q") ?? "").trim();
      const list = qq ? recall(qq, 20) : [...S.mems].sort((a, c) => Number(c.pinned) - Number(a.pinned) || c.created_at.localeCompare(a.created_at)).slice(0, 200);
      return { mode: qq ? "text" : "list", vector: false, embedded: 0, total: S.mems.length, memories: list };
    }
    const c = String(b.content ?? "").trim();
    if (c.length < 2 || c.length > 1000) throw new HttpErr(400, "입력한 내용을 다시 확인해 주세요.");
    const kind = (["preference", "fact", "decision", "note"].includes(String(b.kind)) ? b.kind : "fact") as MemoryKind;
    return { id: remember(c, kind, "user", null, !!b.pinned) };
  }
  if ((r = m(/^\/api\/memory\/(\d+)$/))) {
    const x = S.mems.find((y) => y.id === Number(r![1])); if (!x) throw new HttpErr(404, "기억을 찾을 수 없어요.");
    if (method === "DELETE") { S.mems = S.mems.filter((y) => y !== x); return { ok: true }; }
    if (b.pinned === true && !x.pinned && S.mems.filter((y) => y.pinned).length >= 20) throw new HttpErr(409, "고정 기억은 20개까지예요. 다른 것을 먼저 풀어 주세요.");
    if (b.pinned !== undefined) x.pinned = !!b.pinned;
    if (typeof b.content === "string" && b.content.trim().length >= 2) x.content = b.content.trim().slice(0, 1000);
    return { ok: true };
  }
  if (path === "/api/hr") return hrReport();
  if (path === "/api/office/shift") return { moved: shiftAll(b.action === "start" ? "start" : "end") };
  if (path === "/api/office/meeting") {
    const ids = b.botIds as string[];
    if (ids.length < 2) throw new HttpErr(400, "회의에는 2명 이상 필요해요.");
    if (S.meetings.some((x) => ["running", "paused", "summarizing"].includes(x.status))) throw new HttpErr(409, "이미 진행 중인 회의가 있어요. 먼저 마무리해 주세요.");
    const bs = ids.map(bot);
    if (bs.some((x) => !x || x.role !== "member")) throw new HttpErr(400, "회의에는 팀원만 부를 수 있어요.");
    if (bs.some((x) => !["idle", "offline", "arriving"].includes(x!.activity))) throw new HttpErr(409, "지금 일하고 있는 팀원이 있어요. 잠시 뒤에 다시 모아 주세요.");
    const waits = bs.map((x) => wakeIfAway(x!));
    const mt: Meeting = { id: uid(), topic: String(b.topic), goal: String(b.goal ?? ""), bot_ids: ids, critic_id: (b.criticId as string) ?? null,
      rounds: Math.min(3, Math.max(1, Number(b.rounds ?? 2))), turn: 0, status: "running", transcript: [], summary: null, task_id: null, created_at: now() };
    S.meetings.push(mt);
    later(Math.max(1, ...waits), () => meetingRun(mt.id)); return { id: mt.id };
  }
  if ((r = m(/^\/api\/meetings\/([^/]+)$/))) {
    const mt = S.meetings.find((x) => x.id === r![1]); if (!mt) throw new HttpErr(404, "회의를 찾을 수 없어요.");
    if (method === "GET") return { ...mt, bots: mt.bot_ids.map((id) => S.bots.find((x) => x.id === id)).filter(Boolean).map((x) => ({ id: x!.id, name: x!.name, title: x!.field ?? x!.title, avatar: x!.avatar })),
      doc_id: S.delivs.find((d) => d.task_id === mt.task_id)?.id ?? null };
    if (!["running", "paused"].includes(mt.status)) throw new HttpErr(409, "이미 끝난 회의예요.");
    const a = String(b.action);
    if (a === "pause") mt.status = "paused";
    if (a === "say") { if (!b.text) throw new HttpErr(400, "할 말을 적어 주세요."); mt.transcript.push({ who: "user", name: "대표", text: String(b.text).slice(0, 300), at: now() }); }
    if (a === "finish") mt.turn = mt.bot_ids.length * mt.rounds;
    if ((a === "resume" || a === "finish" || a === "say") && (mt.status === "paused" || a === "finish")) { mt.status = "running"; later(0, () => meetingRun(mt.id)); }
    if (a === "cancel") { mt.status = "cancelled"; mt.bot_ids.forEach((id) => { if (bot(id)?.activity === "meeting") setAct(id, "idle"); }); }
    return { ok: true };
  }
  if (path === "/api/settings") {
    if (method === "GET") return { owner_profile: S.profile, ...S.rules, used_today: S.usedToday, calls_today: S.callsToday };
    for (const k of ["auto_offduty_minutes", "task_minutes", "daily_call_cap", "saver_at_pct"] as const) if (b[k] !== undefined) (S.rules as Record<string, unknown>)[k] = b[k];
    if (b.office_design) S.design = String(b.office_design);
    if (b.owner_profile) S.profile = b.owner_profile as typeof S.profile;
    if (b.daily_credit_cap !== undefined) S.rules.daily_credit_cap = b.daily_credit_cap as number | null;
    if (b.approval_kinds) S.rules.approval_kinds = b.approval_kinds as string[];
    if (b.session_token_budget) S.rules.session_token_budget = Number(b.session_token_budget);
    if (b.custom_rules) S.rules.custom_rules = b.custom_rules as string[];
    if (b.max_round_trips) S.rules.max_round_trips = Number(b.max_round_trips);
    return { ok: true };
  }
  if (path === "/api/tasks") {
    const owner = bot(String(b.ownerId)); if (!owner || owner.role !== "member") throw new HttpErr(404, "담당 팀원을 찾을 수 없어요.");
    const t = newTask({ owner_bot_id: owner.id, title: String(b.title).slice(0, 40), model_tier: owner.model_tier, project: "보드", dispatched: false,
      depends_on: (b.dependsOn as string) || null, reviewer_bot_id: (b.reviewerId as string) || null, source: "board" });
    return { id: t.id, state: b.start ? startTask(t.id) : "ready" };
  }
  if ((r = m(/^\/api\/tasks\/([^/]+)$/))) {
    const t = S.tasks.find((x) => x.id === r![1]); if (!t) throw new HttpErr(404, "작업을 찾을 수 없어요.");
    if (method === "GET") {
      const g = groupOf(t.id);
      const hist = g.flatMap((x) => S.sessions.filter((z) => z.task_id === x.id).flatMap((z) => z.events.map((e) => ({ at: e.at, who: bot(z.manager_bot_id)?.name ?? null, task: x.title, type: e.type, text: e.content }))));
      return { id: g[0].id, title: g[0].title, due_at: g[0].due_at ?? null, plan: g.find((x) => x.plan)?.plan ?? null, plan_state: g[0].plan_state ?? null, chapters: [],
        history: hist.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 60),
        steps: g.map((x) => { const o = bot(x.owner_bot_id), dv = S.delivs.find((z) => z.task_id === x.id); return { ...x, owner: o?.name ?? "", owner_id: x.owner_bot_id, owner_field: o?.field ?? null, owner_avatar: o?.avatar ?? 0, reviewer: bot(x.reviewer_bot_id ?? "")?.name ?? null, sections: null, deliverable_id: dv?.id ?? null, chars: dv?.content.length ?? null }; }) };
    }
    if (method === "PATCH") {
      const g = groupOf(t.id), open = (x: Task) => ["queued", "in_progress", "in_review", "awaiting_approval"].includes(x.status);
      if (b.action === "cancel") {
        const list = g.filter((x) => open(x) && (b.all || x === t || (x.after_ids ?? []).includes(t.id)));
        if (!list.length) throw new HttpErr(409, "이미 끝났거나 취소한 작업이에요.");
        for (const x of list) {
          Object.assign(x, { status: "cancelled", plan_state: null, updated_at: now() }); setAct(x.owner_bot_id, "idle");
          for (const z of S.sessions.filter((y) => y.task_id === x.id && y.status === "running")) { z.status = "failed"; setAct(z.manager_bot_id, "idle"); }
          for (const a of S.approvals.filter((y) => y.task_id === x.id && y.status === "pending")) a.status = "expired";
        }
        tell(tx("{0} 작업을 취소했어요. 이미 끝난 결과물은 그대로 있어요. 다시 하고 싶으면 작업 탭에서 [다시 하기]를 눌러 주세요.", [`"${g[0].title}"`]), g[0].id);
        return { ok: true, cancelled: list.length };
      }
      if (b.action === "retry") {
        const list = g.filter((x) => ["failed", "cancelled"].includes(x.status)); if (!list.length) throw new HttpErr(409, "다시 할 작업이 없어요.");
        for (const x of list) Object.assign(x, { status: "queued", dispatched: true, round_trips: 0, updated_at: now() });
        for (const x of list.filter(isReady)) later(1, () => workerRun(x.id));
        return { ok: true, restarted: list.length };
      }
      if (b.action === "now") { const list = g.filter((x) => x.status === "queued" && isReady(x)); for (const x of list) { x.start_at = null; workerRun(x.id); } return { ok: true, started: list.length }; }
      if (b.action === "accept") { if (!acceptGroup(t.id)) throw new HttpErr(409, "이미 시작한 작업이에요."); return { ok: true }; }
      for (const x of g) x.due_at = b.due_at ? new Date(String(b.due_at)).toISOString() : null;
      return { ok: true };
    }
    if (t.status !== "queued" || t.dispatched) throw new HttpErr(409, method === "DELETE" ? "시작 전 작업만 지울 수 있어요." : "이미 시작한 작업이에요.");
    if (method === "DELETE") { S.tasks = S.tasks.filter((x) => x !== t); return { ok: true }; }
    return { state: startTask(t.id) };
  }
  if (path === "/api/recipes") {
    const rc = RECIPES.find((x) => x.id === b.recipeId); if (!rc) throw new HttpErr(404, "레시피를 찾을 수 없어요.");
    const plan = planRecipe(rc, S.bots.filter((x) => x.status === "active"));
    if (plan.some((p) => !p.bot)) throw new HttpErr(409, "이 레시피를 맡을 팀원이 없어요.");
    const topic = String(b.topic ?? "").trim();
    let prev: string | null = null; const ids: string[] = [];
    for (const p of plan) {
      const approval = p.approval && S.rules.approval_kinds.includes(p.approval) ? p.approval : null;
      const t = newTask({ owner_bot_id: p.bot!.id, title: (topic ? `${p.title} — ${topic}` : p.title).slice(0, 40), brief: `${p.brief}${topic ? `\n주제: ${topic}` : ""}`,
        model_tier: p.tier, project: rc.name.slice(0, 30), depends_on: prev, approval_kind: approval, approval_summary: approval ? p.approvalSummary ?? null : null, source: "recipe" });
      ids.push(t.id); prev = t.id;
    }
    tell(tx("\"{0}\"{1} 시작할게요. {2} 순서로 이어서 해요.", [rc.name, topic ? ` (${topic})` : "", plan.map((p) => `${p.bot!.name}(${(p.bot as { field?: string | null }).field ?? ""})`).join(" → ")]), ids[0]);
    startTask(ids[0]);
    return { ids };
  }
  if (path === "/api/routines") {
    if (method === "GET") return { routines: S.routines.filter((x) => bot(x.bot_id)).sort((a, c) => a.at_time.localeCompare(c.at_time)).map((x) => ({ ...x, bot: bot(x.bot_id)!.name })) };
    if (bot(String(b.botId))?.role !== "lead") throw new HttpErr(400, "반복 업무는 팀장에게 맡겨요.");
    const at = String(b.at);
    S.routines.push({ id: uid(), bot_id: String(b.botId), text: String(b.text), at_time: at, days: b.days as number[], month_day: (b.monthDay as number) ?? null, enabled: true, last_run_at: now() });
    return { ok: true };
  }
  if ((r = m(/^\/api\/routines\/([^/]+)\/run$/))) {
    const x = S.routines.find((y) => y.id === r![1]); if (!x) throw new HttpErr(404, "예약을 찾을 수 없어요.");
    later(0, () => routineRun(x)); return { ok: true };
  }
  if ((r = m(/^\/api\/routines\/([^/]+)$/))) {
    const x = S.routines.find((y) => y.id === r![1]);
    if (method === "DELETE") S.routines = S.routines.filter((y) => y !== x);
    else if (x) { if (b.enabled && !x.enabled) x.last_run_at = now(); x.enabled = !!b.enabled; }
    return { ok: true };
  }
  if (path === "/api/ai") {
    if (method === "GET") return { connections: S.ai, server_key: false };
    const P: Record<string, [string, RegExp | null]> = { gemini: ["제미나이 (Google)", /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,})$/], groq: ["Groq", /^gsk_[0-9A-Za-z]{20,}$/],
      openrouter: ["OpenRouter (무료 모델)", /^sk-or-[0-9A-Za-z_-]{20,}$/], anthropic: ["클로드 (유료 키)", /^sk-ant-[0-9A-Za-z_-]{20,}$/], custom: ["직접 입력 (OpenAI 호환)", null] };
    const key = String(b.key ?? ""), got = !b.provider && !b.catalog && !b.base_url ? guessByKey(key) : null;
    if (!b.provider && !b.catalog && !b.base_url && !got) throw new HttpErr(400, "이 키가 어느 회사 것인지 알아보지 못했어요. 회사 이름으로 찾거나 주소를 적어 주세요.");
    if (got && "provider" in got) b.provider = got.provider; else if (got && "catalog" in got) b.catalog = got.catalog;
    if (!b.provider) b.provider = "custom";
    const [name0, re] = P[String(b.provider)] ?? ["?", null], name = b.provider === "custom" ? String(b.label || b.catalog || name0) : name0;
    if (re && !re.test(key)) throw new HttpErr(400, `${name} 키 모양이 아니에요. 다른 곳의 키를 붙여 넣지 않았는지 확인해 주세요.`);
    S.ai = S.ai.filter((x) => x.provider !== b.provider || (b.provider === "custom" && x.name !== name));
    const demo = ["체험판이라 실제로 연결하지 않아요"];
    S.ai.push({ id: uid(), provider: String(b.provider), name, key_hint: key ? `••••${key.slice(-4)}` : "(키 없음)", models: { reasoning: demo, coding: demo, light: demo },
      enabled: true, free: b.provider !== "anthropic" && !b.paid, last_error: null, last_ok_at: now(), base_url: (b.base_url as string) ?? null });
    return { ok: true, note: "체험판에서는 연결 모양만 보여 드려요. 키는 어디에도 보내지 않아요. 진짜 앱에서는 이 키로 팀이 진짜 AI로 일해요." };
  }
  if ((r = m(/^\/api\/ai\/([^/]+)$/))) {
    const x = S.ai.find((y) => y.id === r![1]);
    if (method === "GET") return { models: [] };
    if (method === "POST") return { ok: true, model: tx("체험판이라 실제로 연결하지 않아요") };
    if (method === "DELETE") S.ai = S.ai.filter((y) => y !== x);
    else if (x) { if (b.enabled !== undefined) x.enabled = !!b.enabled; if (b.first) S.ai = [x, ...S.ai.filter((y) => y !== x)]; }
    return { ok: true };
  }
  if (path === "/api/deliverables") {
    return { deliverables: S.delivs.slice(0, 100).map((d) => { const t = S.tasks.find((x) => x.id === d.task_id); const o = S.bots.find((x) => x.id === t?.owner_bot_id);
      return { id: d.id, title: d.title, version: d.version, created_at: d.created_at, task_status: t?.status, source: t?.source, owner: o?.name ?? "", avatar: o?.avatar ?? 0, project: t?.project ?? "" }; }) };
  }
  if ((r = m(/^\/api\/deliverables\/([^/]+)$/))) { const d = S.delivs.find((y) => y.id === r![1]); if (!d) throw new HttpErr(404, "결과물을 찾을 수 없어요."); return d; }
  if (path === "/api/bots/hire") {
    const name = String(b.name).trim();
    if (name === "아틀라스" || S.bots.some((x) => x.status === "active" && x.name === name)) throw new HttpErr(409, "같은 이름의 팀원이 이미 있어요.");
    if (members().length >= 8) throw new HttpErr(409, "팀원은 최대 8명까지 둘 수 있어요");
    const l = lead(); if (!l) throw new HttpErr(409, "먼저 팀을 만들어 주세요.");
    const desk = Math.max(0, ...members().map((x) => x.desk)) + 1;
    const days = b.days ? Number(b.days) : null;
    const x = mk({ name, title: tx("{0} 담당", [String(b.field)]), mission: String(b.role), model_tier: b.model_tier as Tier, role: "member", field: String(b.field), parent_id: l.id,
      avatar: (desk * 5 + 3) % 11, desk, employment: days ? "contract" : "permanent", contract_project: days ? String(b.field) : null,
      contract_until: days ? new Date(Date.now() + days * 864e5).toISOString().slice(0, 10) : null });
    S.bots.push(x); refreshSouls();
    tell(tx("인사팀: {0} 님이 {1} 팀원으로 합류했어요{2}. 이제 {3} 팀장이 알맞은 일을 맡길 거예요.", [name, String(b.field), days ? tx(" ({0}일 계약)", [days]) : "", l.name]), null, "system");
    later(4, () => settle(x.id, "arriving"));
    return { id: x.id };
  }
  if ((r = m(/^\/api\/bots\/([^/]+)\/messages$/))) {
    const id = r[1];
    if (method === "GET") { const after = Number(q.get("after") ?? 0); return { messages: S.msgs.filter((x) => x.bot_id === id && x.id > after) }; }
    const x = bot(id); if (!x) throw new HttpErr(404, "대화방을 찾을 수 없어요.");
    if (x.role !== "lead") throw new HttpErr(400, "일은 팀장에게 말씀해 주세요. 팀장이 알맞은 팀원에게 나눠 줘요.");
    const to = S.msgs.find((y) => y.id === (b.reply_to ?? b.ask_id) && y.bot_id === id && y.author !== "system"); if (b.reply_to && !to) throw new HttpErr(404, "답글을 달 말을 찾을 수 없어요.");
    const topic = b.reply_to ? to!.topic ?? to!.id : to?.topic ?? null;
    const before = [...S.msgs].reverse().find((y) => (b.ask_id ? y.id === b.ask_id : y.bot_id === id && y.author !== "system" && ((y.topic ?? null) === topic || y.id === topic)));
    const answered = !!before && S.msgs.some((y) => y.id > before.id && y.author === "user" && (y.topic === before.id || (y.topic ?? null) === (before.topic ?? null)));
    const ask = before?.extra?.type === "ask" && (b.ask_id || !answered) ? before.extra : null;
    say(id, String(b.text), "user", null, null, topic);
    const fids = Array.isArray(b.file_ids) ? (b.file_ids as string[]).filter((f) => S.files.some((x) => x.id === f)) : [];
    if (fids.length) S.msgs[S.msgs.length - 1].file_ids = fids;
    if (overCalls()) later(0.5, () => say(id, tx("오늘 AI 사용 한도에 닿아서 이 일은 내일 이어서 할게요. 급하면 더 보기 › 비용·안전에서 한도를 올려 주세요."), "bot", null, null, topic));
    else later(0, () => managerHandle({ text: String(b.text), ask: ask?.request, topic }));
    return { ok: true };
  }
  if ((r = m(/^\/api\/bots\/([^/]+)\/call$/)) && method === "POST") {
    const x = bot(r[1]); if (!x || x.role === "lead") throw new HttpErr(404, "팀원을 찾을 수 없어요.");
    const mine = S.tasks.filter((t) => t.owner_bot_id === x.id && t.status !== "cancelled").reverse().slice(0, 4);
    const a = mockCall(x, mine.map((t) => ({ title: t.title, status: t.status, text: S.delivs.filter((d) => d.task_id === t.id).at(-1)?.content ?? "" })), String(b.text));
    const l = lead();
    if (a.task && l) { const ask = tx("{0} 님과 통화하면서 부탁한 일이에요: {1}", [x.name, a.task]); say(l.id, ask, "user"); later(0, () => managerHandle({ text: ask })); }
    return { say: a.say, passed: !!a.task };
  }
  // 위키: 체험판에서는 끝난 일이 글로 쌓이는 모습만 보여 준다
  if (path === "/api/wiki") {
    if (method !== "GET") throw new HttpErr(400, "체험판에서는 자료를 정리하지 않아요. 진짜 앱에서 해 보세요.");
    const last = (id: string) => S.delivs.filter((d) => d.task_id === id).at(-1), ended = S.tasks.filter((t) => t.status === "done" && last(t.id)), at = q.get("path");
    if (at) { const t = ended.find((x) => x.id === at); if (!t) throw new HttpErr(404, "글을 찾을 수 없어요."); return { path: `wiki/queries/${t.title}.md`, text: last(t.id)!.content }; }
    const find = q.get("q")?.toLowerCase();
    if (find) return { hits: ended.filter((t) => `${t.title} ${last(t.id)!.content}`.toLowerCase().includes(find)).map((t) => ({ path: t.id, title: t.title })) };
    return { local: false, wikis: [{ id: "demo", name: tx("우리 팀 위키"), path: tx("체험판: 끝난 일이 여기에 글로 쌓여요"), autosave: true, readonly: false, enabled: true, shaped: true, sources: 0, fresh: 0, ingest: null, error: null, pages: ended.map((t) => ({ path: t.id, title: t.title, kind: "queries" })) }] };
  }
  if (path === "/api/voice") return { available: false, state: null };
  if ((r = m(/^\/api\/bots\/([^/]+)\/terminal$/))) {
    const x = bot(r[1]); if (!x) throw new HttpErr(404, "팀원을 찾을 수 없어요.");
    const mine = new Set(S.tasks.filter((t) => t.owner_bot_id === x.id).map((t) => t.id));
    const runs = S.runs.filter((y) => mine.has(y.task_id)).slice(0, 20).map((y) => ({ id: y.id ?? y.deliv_id, command: y.command ?? "", exit_code: y.exit_code, timed_out: y.timed_out,
      duration_ms: y.ms, stdout: y.stdout, stderr: y.stderr, cut: false, files: y.files ?? [], error: y.error, created_at: y.at ?? now(),
      task_title: S.tasks.find((t) => t.id === y.task_id)?.title ?? "", version: y.version ?? null }));
    const ls = [...S.sessions].reverse().find((y) => y.manager_bot_id === x.id && y.status === "running");
    return { runs, live: ls ? { label: ls.label, last: ls.events[ls.events.length - 1]?.content ?? null } : null };
  }
  if ((r = m(/^\/api\/bots\/([^/]+)\/terminate$/))) {
    const x = bot(r[1]); if (!x || x.role !== "member") throw new HttpErr(400, "팀원만 내보낼 수 있어요.");
    if (members().length <= 2) throw new HttpErr(409, "팀원은 2명 이상 있어야 해요.");
    if (S.approvals.some((a) => a.status === "pending" && a.payload.botId === x.id)) throw new HttpErr(409, "이미 결재를 기다리고 있어요.");
    const at = atlas()!;
    S.approvals.push({ id: uid(), kind: "bot_termination", summary: tx("{0} 팀원 내보내기", [x.name]), payload: { botId: x.id }, created_at: now(), task_id: null, requested_by: at.id, status: "pending", decision_note: null });
    setAct(at.id, "awaiting_approval", tx("{0} 내보내기 결재 요청", [x.name]));
    tell(tx("인사팀: {0} 님 내보내기 결재를 올렸어요.", [x.name]), null, "system");
    return { ok: true };
  }
  if ((r = m(/^\/api\/bots\/([^/]+)$/))) {
    const x = S.bots.find((y) => y.id === r![1]); if (!x) throw new HttpErr(404, "팀원을 찾을 수 없어요.");
    if (method === "PATCH") {
      if (b.name && String(b.name) !== x.name && S.bots.some((y) => y.status === "active" && y.name === String(b.name))) throw new HttpErr(409, "같은 이름이 이미 있어요.");
      if (b.name) x.name = String(b.name);
      if (b.field && x.role === "member") { x.field = String(b.field); x.title = tx("{0} 담당", [String(b.field)]); }
      if (b.mission) x.mission = String(b.mission);
      if (b.model_tier) x.model_tier = b.model_tier as Tier;
      if (b.task_minutes !== undefined) x.task_minutes = b.task_minutes as number | null;
      if (typeof b.avatar === "number" && b.avatar >= 0) x.avatar = b.avatar;
      if (typeof b.soul_extra === "string") { if (b.soul_extra.length > 1500) throw new HttpErr(400, "덧붙일 지시는 1500자까지예요."); x.soul_extra = b.soul_extra.trim(); }
      if (b.doc_template !== undefined) { const t = b.doc_template == null ? "" : String(b.doc_template); if (t.length > 8000) throw new HttpErr(400, "입력한 내용을 다시 확인해 주세요."); x.doc_template = t.trim() || null; }
      if (b.template_file_id !== undefined) {
        if (b.template_file_id && !S.files.some((f) => f.id === b.template_file_id)) throw new HttpErr(404, "양식 파일을 찾을 수 없어요.");
        x.template_file_id = (b.template_file_id as string | null) || null;
      }
      if (S.org && x.role === "lead") S.org = { ...S.org, lead: { ...S.org.lead, name: x.name, mission: x.mission } };
      refreshSouls();
      return { ok: true };
    }
    const own = S.tasks.filter((t) => t.owner_bot_id === x.id);
    return {
      bot: { ...x, hired_at: now(), task_minutes: x.task_minutes ?? null, team_minutes: S.rules.task_minutes, template_file_name: S.files.find((f) => f.id === x.template_file_id)?.name ?? null },
      sessions: S.sessions.filter((s) => s.manager_bot_id === x.id).slice(-15).reverse(),
      deliverables: S.delivs.filter((d) => S.tasks.find((t) => t.id === d.task_id)?.owner_bot_id === x.id).map((d) => ({ ...d, task_status: S.tasks.find((t) => t.id === d.task_id)?.status })),
      stats: { done: own.filter((t) => t.status === "done").length, open: own.filter((t) => !["done", "failed", "cancelled"].includes(t.status)).length },
    };
  }
  if ((r = m(/^\/api\/approvals\/([^/]+)$/))) {
    const a = S.approvals.find((y) => y.id === r![1] && y.status === "pending"); if (!a) throw new HttpErr(409, "이미 처리된 결재예요.");
    a.status = b.approve ? "approved" : "rejected"; a.decision_note = (b.note as string) || null;
    later(0, () => approvalAfter(a)); return { ok: true };
  }
  // 참고 파일 (올리기는 installSim에서: 본문이 파일이라서)
  // 외부 앱 연동: 체험판은 실제로 보내지 않는다 (캘린더 일정만 화면에서 다뤄 본다)
  if (path === "/api/integrations" && method === "GET") return { integrations: [] };
  if (path === "/api/integrations" && method === "POST") throw new HttpErr(400, "체험판에서는 슬랙·메일·카톡을 실제로 연결하지 않아요. 진짜 앱에서 해 보세요.");
  if (path === "/api/web" && method === "GET") return { enabled: true, provider: "auto", hint: null, engine: "searxng", builtin: true, used: 0, per_day: 80 };
  if (path === "/api/web") throw new HttpErr(400, "체험판에서는 실제로 인터넷 검색을 하지 않아요. 진짜 앱에서 해 보세요.");
  if (path === "/api/calendar/month") {
    const [y, mo] = String(q.get("m")).split("-").map(Number);
    const from = new Date(fromKst(y, mo, 1).getTime() - 7 * 86400000), to = new Date(fromKst(y, mo + 1, 1).getTime() + 7 * 86400000);
    const inside = (v?: string | null) => !!v && new Date(v) >= from && new Date(v) <= to;
    const tasks = S.tasks.filter((x) => !x.group_id || x.group_id === x.id).map((x) => { const g = groupOf(x.id); return { id: x.id, title: x.title, due_at: x.due_at ?? null, start_at: x.start_at ?? null, resume_at: null,
      deadline: x.plan?.deadline ?? null, deadline_from: x.plan?.deadline_from ?? null, proposed: g.some((z) => z.plan_state === "proposed"), steps: g.length, done: g.filter((z) => z.status === "done").length,
      statuses: g.map((z) => z.status), owners: [...new Set(g.map((z) => bot(z.owner_bot_id)?.name ?? ""))] }; }).filter((x) => inside(x.due_at) || inside(x.start_at) || inside(x.deadline));
    const routines = S.routines.filter((x) => bot(x.bot_id)).map((x) => ({ ...x, bot: bot(x.bot_id)!.name }));
    const runs = routines.filter((x) => x.enabled).flatMap((x) => occurrences({ days: x.days, at: x.at_time, monthDay: x.month_day }, new Date() > from ? new Date() : from, to, 60).map((d) => ({ routine: x.id, at: d.toISOString() })));
    return { tasks, events: S.events.filter((e) => inside(e.starts_at)), routines, runs };
  }
  if (path === "/api/calendar" && method === "GET") return { events: [...S.events].sort((a, b) => a.starts_at.localeCompare(b.starts_at)), subscribed: false };
  if (path === "/api/calendar" && method === "POST") {
    if (b.action !== "add") throw new HttpErr(400, "체험판에서는 구독 주소를 만들 수 없어요. 진짜 앱에서 해 보세요.");
    if (!String(b.title ?? "").trim()) throw new HttpErr(400, "입력한 내용을 다시 확인해 주세요.");
    const id = uid(); S.events.push({ id, title: String(b.title).slice(0, 200), starts_at: new Date(String(b.starts_at)).toISOString(), minutes: Number(b.minutes ?? 60), note: "", created_by: "owner" });
    return { ok: true, id };
  }
  if ((r = m(/^\/api\/calendar\/([^/]+)$/)) && method === "DELETE") { S.events = S.events.filter((e) => e.id !== r![1]); return { ok: true }; }
  // 설치형에만 있는 것: 내 컴퓨터 AI, 익명 사용 통계
  if (path === "/api/local-ai") return { available: false };
  if (path === "/api/usage") return { on: false, consent: null, ask: false, question: null };
  if (path === "/api/files" && method === "GET") return { files: S.files.map(({ blob: _b, ...f }) => f) };
  if ((r = m(/^\/api\/files\/([^/]+)\/(preview|summary)$/))) {
    const f = S.files.find((x) => x.id === r![1]); if (!f) throw new HttpErr(404, "파일을 찾을 수 없어요.");
    if (r[2] === "summary") {
      if (!f.text) throw new HttpErr(400, "글자를 읽지 못한 파일이라 요약할 수 없어요.");
      f.summary_state = "running"; later(1.2, () => { f.summary = mockSummary(f.text ?? ""); f.summary_state = null; }); return { ok: true };
    }
    const { blob: _b, ...out } = f; return { file: { ...out, text: f.text ?? "" } };
  }
  if ((r = m(/^\/api\/files\/([^/]+)$/)) && method === "DELETE") {
    if (!S.files.some((f) => f.id === r![1])) throw new HttpErr(404, "파일을 찾을 수 없어요.");
    S.files = S.files.filter((f) => f.id !== r![1]); for (const x of S.bots) if (x.template_file_id === r![1]) x.template_file_id = null; return { ok: true };
  }
  throw new HttpErr(404, "없는 기능이에요.");
}

/** 체험판 파일 올리기: 이 브라우저 안에만 두고, 글자 파일·워드·엑셀·파워포인트·한글(hwpx)은 글자도 읽어요 */
async function uploadSim(name: string, mime: string, blob: Blob) {
  if (!blob.size) throw new HttpErr(400, "빈 파일이에요.");
  if (blob.size > 20 * 1024 * 1024) throw new HttpErr(413, tx("파일이 너무 커요. 하나에 {0}MB까지 올릴 수 있어요.", [20]));
  const got = extractText(name, mime, new Uint8Array(await blob.arrayBuffer())) ?? { text: "", note: "체험판에서는 PDF 글자를 읽지 않아요. 진짜 앱에서는 읽어요" };
  const f: RefF = { id: uid(), name, mime, size: blob.size, chars: got.text.length, note: got.note, created_at: now(), blob, text: got.text.slice(0, 40000), summary: null, summary_state: null };
  S.files.push(f);
  const { blob: _b, ...out } = f;
  return { file: out };
}

export function installSim(onGo: (url: string) => void) {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "https://demo.local");
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    const json = (out: unknown, status = 200) => new Response(JSON.stringify(out), { status, headers: { "content-type": "application/json" } });
    // 파일은 본문이 JSON이 아니라서 따로
    if (url.pathname === "/api/files" && init?.method === "POST" && init.body instanceof Blob) {
      try { return json(await uploadSim(url.searchParams.get("name") ?? "file", (init.headers as Record<string, string>)?.["content-type"] ?? "", init.body)); }
      catch (e) { return json({ error: (e as Error).message }, e instanceof HttpErr ? e.status : 500); }
    }
    if (/^\/api\/bots\/[^/]+\/photo$/.test(url.pathname)) return json({ error: tx("체험판에서는 사진 올리기를 할 수 없어요. 진짜 앱에서 해 보세요.") }, 400);
    const fm = url.pathname.match(/^\/api\/files\/([^/]+)$/);
    if (fm && (init?.method ?? "GET") === "GET") {
      const f = S.files.find((x) => x.id === fm[1]);
      return f ? new Response(f.blob, { headers: { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` } }) : json({ error: "파일을 찾을 수 없어요." }, 404);
    }
    try {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      const out = route((init?.method ?? "GET").toUpperCase(), url.pathname, url.searchParams, body);
      return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    } catch (e) {
      return new Response(JSON.stringify({ error: (e as Error).message }), { status: e instanceof HttpErr ? e.status : 500, headers: { "content-type": "application/json" } });
    }
  };
  (globalThis as { __orchGo?: (u: string) => void }).__orchGo = (u) => onGo(u);
}

/** '완성된 팀 바로 보기': 가입·AI 연결·팀 만들기를 건너뛰고 바로 일하는 팀으로 */
export function seedTeam(kind: Kind = "company") {
  S.user = S.user ?? { email: "demo@orchestra.local", name: tx("대표") };
  S.workspace = true;
  applyOrg(PRESET(kind, kind === "university" ? tx("별빛 코딩스쿨") : tx("룸레인")));
  S.goal = kind === "university" ? tx("중고등학생에게 코딩을 가르치는 학원을 열고 싶어요") : tx("자취생을 위한 생활용품 온라인 쇼핑몰을 열고 싶어요");
  S.guide = bookGuide(kind, topicOf()); pend(2, () => guidePlan());
}

/** 체험판에서 가입했는지 (첫 화면 대신 프로젝트 목록을 보여 준다) */
export const demoSignedIn = () => !!S.user;
