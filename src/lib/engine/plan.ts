import { currentTopic } from "./topic";
import { tx } from "@/lib/i18n";
import { quoted } from "@/lib/ko";
import type { PoolClient } from "pg";
import { freeInfo } from "../llm";
import { findDeadline, makePlan, nextMidnight, parseDue, parsePages, planWords, when, type Plan } from "../schedule";
import type { Ctx } from "./common";
import { hrReport } from "./hr";
import { getLead, log, say, setActivity, tell } from "./office";
import { enqueue } from "./queue";

/**
 * 기한·취소·이어 하기
 * - 큰 일은 시작하기 전에 팀장이 인사팀(남은 무료 사용량)과 계산해서 기한을 먼저 제시한다
 * - 답이 없으면 AUTO_MIN 분 뒤 알아서 시작한다 (비용 0원이고 언제든 취소할 수 있어서)
 */
export const AUTO_MIN = Number(process.env.PLAN_AUTO_MIN) || 30;
const ACTIVE = ["queued", "in_progress", "in_review", "awaiting_approval"];

type Row = { id: string; title: string; status: string; group_id: string | null; stage: number; pages: number; due_at: Date | null; start_at: Date | null;
  plan_state: string | null; plan: Plan | null; dispatched: boolean; owner_bot_id: string; reviewer_bot_id: string | null; file_ids: string[]; brief: string; after_ids: string[]; depends_on: string | null };
/** 한 묶음(팀장이 나눠 준 단계들) */
export async function groupOf(db: PoolClient, id: string) {
  return (await db.query<Row>(`SELECT t.id, t.title, t.status, t.group_id, t.stage, t.pages, t.due_at, t.start_at, t.plan_state, t.plan, t.dispatched, t.owner_bot_id, t.reviewer_bot_id, t.file_ids, t.brief, t.after_ids, t.depends_on
      FROM tasks t JOIN tasks me ON me.id = $1 WHERE t.id = me.id OR (me.group_id IS NOT NULL AND t.group_id = me.group_id) ORDER BY t.stage, t.created_at`, [id])).rows;
}

/** 첨부 자료에서 제출 마감 찾기: 이번에 고른 파일 먼저, 없으면 제출·공고 관련 일일 때만 나머지 파일에서 */
export async function fileDeadline(db: PoolClient, focus: string[], ask: string) {
  const rows = (await db.query<{ id: string; name: string; text: string }>(`SELECT id, name, left(text, 120000) AS text FROM tenant_files ORDER BY created_at`)).rows;
  const look = (list: typeof rows) => { for (const f of list) { const d = findDeadline(f.text); if (d) return { at: d.at, from: f.name }; } return null; };
  return look(rows.filter((f) => focus.includes(f.id))) ?? (/제안|입찰|공고|신청|제출|지원|공모|응모|첨부|파일|양식|proposal|bid|apply|application|attach/i.test(ask) ? look(rows) : null);
}

export async function planFor(db: PoolClient, o: { pages: number; steps: number; askedDue: string | null; focus: string[]; ask: string; now?: Date; deadline?: { at: string; from: string } | null }) {
  const hr = await hrReport(db);
  const { free, small } = await freeInfo(db);
  return makePlan({ pages: o.pages, steps: o.steps, cap: hr.cap, used: hr.calls, pct: hr.pct, now: o.now ?? new Date(), askedDue: o.askedDue,
    deadline: o.deadline === undefined ? await fileDeadline(db, o.focus, o.ask) : o.deadline, free, small });
}

export const planText = (p: Plan) => planWords(p, AUTO_MIN);

/** 마감 알림 예약: 하루 전 + 마감 때 (그때 이미 끝났거나 기한이 바뀌었으면 아무 일도 안 한다) */
export async function remindDue(db: PoolClient, tenantId: string, headId: string, due: string) {
  const left = (new Date(due).getTime() - Date.now()) / 1000;
  if (left > 26 * 3600) await enqueue(db, tenantId, "task.due", { taskId: headId, due, kind: "soon" }, left - 24 * 3600);
  if (left > 0) await enqueue(db, tenantId, "task.due", { taskId: headId, due, kind: "over" }, left + 60);
}
export async function setDue(db: PoolClient, tenantId: string, id: string, due: string | null) {
  const g = await groupOf(db, id);
  if (!g.length) return false;
  await db.query(`UPDATE tasks SET due_at = $2, plan = CASE WHEN plan IS NULL OR $2::timestamptz IS NULL THEN plan ELSE plan || jsonb_build_object('due_at', $3::text) END WHERE id = ANY($1::uuid[])`, [g.map((t) => t.id), due, due]);
  if (due) await remindDue(db, tenantId, g[0].id, due);
  return true;
}

/** 첫 단계들을 시작시킨다 (예약 시각이 있으면 그때) */
export async function launch(db: PoolClient, tenantId: string, g: Row[]) {
  const ids = new Set(g.map((t) => t.id));
  const first = g.filter((t) => t.status === "queued" && !(t.after_ids ?? []).some((a) => ids.has(a)) && !(t.depends_on && ids.has(t.depends_on)));
  for (const [i, t] of first.entries()) {
    const wait = t.start_at ? Math.max(0, (new Date(t.start_at).getTime() - Date.now()) / 1000) : 0;
    await enqueue(db, tenantId, "worker.run", { taskId: t.id }, wait || 1 + i * 0.5);
  }
}

/** [이 일정으로 시작] 또는 답이 없어서 자동 시작 */
export async function acceptPlan(db: PoolClient, tenantId: string, id: string, auto = false) {
  const g = await groupOf(db, id);
  const r = await db.query(`UPDATE tasks SET plan_state = 'accepted', updated_at = now() WHERE id = ANY($1::uuid[]) AND plan_state = 'proposed'`, [g.map((t) => t.id)]);
  if (!r.rowCount) return false;
  const due = g[0].due_at ? new Date(g[0].due_at).toISOString() : null;
  if (due) await remindDue(db, tenantId, g[0].id, due);
  await launch(db, tenantId, g);
  await tell(db, tenantId, auto ? tx("답이 없으셔서 제시한 일정대로 시작했어요. {0}까지 끝낼게요. 멈추려면 [작업 취소]를 눌러 주세요.", [due ? when(due) : tx("가능한 한 빨리")])
    : tx("네, 바로 시작할게요. {0}까지 끝내고 알려 드릴게요. 캘린더에서 진행 상황을 볼 수 있어요.", [due ? when(due) : tx("가능한 한 빨리")]), g[0].id);
  await log(db, tenantId, null, tx("{0} 일정 확정: {1}", [quoted(g[0].title, "은/는"), due ? when(due) : ""]));
  return true;
}
export async function planAuto({ db, tenantId }: Ctx, p: { taskId: string }) { await acceptPlan(db, tenantId, p.taskId, true); }

/** 제안한 계획을 다시 계산 (장수나 기한을 바꿔 달라고 했을 때) */
export async function replan(db: PoolClient, tenantId: string, id: string, o: { pages?: number | null; due?: string | null }) {
  const g = await groupOf(db, id);
  const old = g.find((t) => t.plan)?.plan;
  if (!old || g.some((t) => t.plan_state !== "proposed")) return null;
  const long = g.filter((t) => t.pages > 0).sort((a, b) => b.pages - a.pages)[0];
  const pages = o.pages ? Math.min(300, o.pages) : old.pages;
  if (long && o.pages) {
    await db.query(`UPDATE tasks SET pages = $2, brief = brief || $3 WHERE id = $1`, [long.id, pages, tx("\n분량 변경: 약 {0}장", [pages])]);
  }
  const plan = await planFor(db, { pages, steps: g.length, askedDue: o.due ?? old.asked_due, focus: [], ask: "", deadline: old.deadline ? { at: old.deadline, from: old.deadline_from ?? "" } : null });
  await db.query(`UPDATE tasks SET due_at = $2 WHERE id = ANY($1::uuid[])`, [g.map((t) => t.id), plan.due_at]);
  await db.query(`UPDATE tasks SET plan = $2 WHERE id = $1`, [g[0].id, JSON.stringify(plan)]);
  return plan;
}

// ───────── 취소 · 다시 하기 · 지금 하기 ─────────
/** 취소: 이 작업과, 이 결과를 기다리는 다음 작업들 (all이면 묶음 전체). 이미 끝난 것은 그대로 둔다 */
export async function cancelTasks(db: PoolClient, tenantId: string, id: string, all: boolean) {
  const ids = all ? (await groupOf(db, id)).map((t) => t.id) : (await db.query<{ id: string }>(
    `WITH RECURSIVE down AS (
       SELECT id FROM tasks WHERE id = $1
       UNION SELECT t.id FROM tasks t JOIN down d ON t.depends_on = d.id OR d.id = ANY(t.after_ids)
     ) SELECT id FROM down`, [id])).rows.map((r) => r.id);
  const hit = (await db.query<{ id: string; title: string; owner_bot_id: string; reviewer_bot_id: string | null }>(
    `UPDATE tasks SET status = 'cancelled', resume_at = NULL, updated_at = now() WHERE id = ANY($1::uuid[]) AND status = ANY($2) RETURNING id, title, owner_bot_id, reviewer_bot_id`, [ids, [...ACTIVE, "failed"]])).rows;
  if (!hit.length) return [];
  const done = hit.map((t) => t.id);
  await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = ANY($1::uuid[]) AND status IN ('running', 'queued')`, [done]);
  await db.query(`UPDATE jobs SET status = 'done', last_error = 'cancelled' WHERE status = 'queued' AND payload->>'taskId' = ANY($1::text[])`, [done]);
  const asked = (await db.query<{ requested_by: string }>(`UPDATE approval_requests SET status = 'expired' WHERE task_id = ANY($1::uuid[]) AND status = 'pending' RETURNING requested_by`, [done])).rows;
  // 이 일을 하던 팀원은 자리로 (다른 일을 하고 있으면 그대로)
  const bots = [...new Set([...hit.flatMap((t) => [t.owner_bot_id, t.reviewer_bot_id]), ...asked.map((a) => a.requested_by)].filter(Boolean))] as string[];
  await db.query(`UPDATE manager_bots b SET activity = 'idle', activity_label = NULL, activity_target = NULL, activity_at = now()
     WHERE b.id = ANY($1::uuid[]) AND b.activity IN ('working', 'visiting', 'awaiting_approval')
       AND NOT EXISTS (SELECT 1 FROM worker_sessions w WHERE w.manager_bot_id = b.id AND w.status = 'running')`, [bots]);
  return hit;
}

/** 멈췄거나 취소한 일을 다시: 묶음에서 안 끝난 것만 처음 상태로 (긴 문서는 써 둔 절부터 이어서) */
export async function retryTasks(db: PoolClient, tenantId: string, id: string) {
  const g = await groupOf(db, id);
  const ids = g.filter((t) => ["failed", "cancelled"].includes(t.status)).map((t) => t.id);
  if (!ids.length) return 0;
  await db.query(`UPDATE tasks SET status = 'queued', dispatched = true, round_trips = 0, worked_seconds = 0, start_at = NULL, resume_at = NULL, restarted_at = now(), updated_at = now(),
      plan_state = CASE WHEN plan_state = 'proposed' THEN 'accepted' ELSE plan_state END WHERE id = ANY($1::uuid[])`, [ids]);
  const ready = (await db.query<{ id: string }>(`SELECT t.id FROM tasks t LEFT JOIN tasks d ON d.id = t.depends_on WHERE t.id = ANY($1::uuid[])
      AND (d.id IS NULL OR d.status = 'done') AND NOT EXISTS (SELECT 1 FROM tasks a WHERE a.id = ANY(t.after_ids) AND a.status <> 'done')`, [ids])).rows;
  for (const r of ready) await enqueue(db, tenantId, "worker.run", { taskId: r.id }, 0.5);
  return ids.length;
}

/** 예약했거나 쉬는 중인 일을 지금 바로 */
export async function runNow(db: PoolClient, tenantId: string, id: string) {
  const ids = (await groupOf(db, id)).filter((t) => ACTIVE.includes(t.status)).map((t) => t.id);
  await db.query(`UPDATE tasks SET start_at = NULL, resume_at = NULL, updated_at = now() WHERE id = ANY($1::uuid[])`, [ids]);
  const r = await db.query(`UPDATE jobs SET run_at = now() WHERE status = 'queued' AND type IN ('worker.run', 'review.run', 'doc.step') AND payload->>'taskId' = ANY($1::text[])`, [ids]);
  return r.rowCount ?? 0;
}

// ───────── 마감 알림 ─────────
export async function dueCheck({ db, tenantId }: Ctx, p: { taskId: string; due: string; kind: "soon" | "over" }) {
  const g = await groupOf(db, p.taskId);
  if (!g.length || !g[0].due_at || new Date(g[0].due_at).getTime() !== new Date(p.due).getTime()) return; // 기한이 바뀌었다
  const open = g.filter((t) => ACTIVE.includes(t.status));
  if (!open.length) return;
  const done = g.length - open.length;
  const appr = open.some((t) => t.status === "awaiting_approval");
  const sec = (await db.query<{ a: number; b: number }>(`SELECT count(*) FILTER (WHERE status IN ('written', 'ok'))::int AS a, count(*)::int AS b FROM doc_sections WHERE task_id = ANY($1::uuid[])`, [g.map((t) => t.id)])).rows[0];
  const at = tx("{0}/{1} 단계", [done, g.length]) + (sec.b ? tx(" · 절 {0}/{1}", [sec.a, sec.b]) : "");
  await tell(db, tenantId, p.kind === "soon"
    ? tx("내일이 마감이에요: \"{0}\" ({1}). 지금 {2}까지 했어요.{3}", [g[0].title, when(p.due), at, appr ? tx(" 결재만 해 주시면 끝나요.") : ""])
    : tx("\"{0}\" 기한이 지났는데 아직 {1}예요. 계속 이어서 하고 있어요.{2}", [g[0].title, at, appr ? tx(" 결재만 해 주시면 끝나요.") : ""]), g[0].id, "system");
}

// ───────── 무료 한도에 걸렸을 때: 실패가 아니라 '쉬었다 이어 하기' ─────────
const RETRY_SEC = Number(process.env.RETRY_BASE_SEC) || 600;
const MAX_WAITS = 14;
/** 429 = 오늘 한도를 다 씀 → 자정 지나서 / 503 = 무료 AI가 모두 쉬는 중 → 10분, 20분, 40분 … 뒤. 더 미룰 수 없으면 null */
export function waitFor(status: number, n: number): number | null {
  if (n >= MAX_WAITS) return null;
  if (status === 429) return process.env.RETRY_BASE_SEC ? RETRY_SEC : Math.ceil((nextMidnight(new Date(), 5 + (n % 5)).getTime() - Date.now()) / 1000);
  return status === 503 ? Math.min(RETRY_SEC * 2 ** n, RETRY_SEC * 12) : null;
}
export async function rested(db: PoolClient, tenantId: string, taskId: string, sec: number, status: number, first: boolean) {
  const at = new Date(Date.now() + sec * 1000);
  const t = (await db.query<{ title: string; owner_bot_id: string; reviewer_bot_id: string | null; status: string; due_at: Date | null }>(
    `UPDATE tasks SET resume_at = $2, status = CASE WHEN status = 'in_progress' AND NOT EXISTS (SELECT 1 FROM worker_sessions w WHERE w.task_id = tasks.id AND w.status IN ('running', 'queued')) THEN 'queued' ELSE status END, updated_at = now()
      WHERE id = $1 AND status = ANY($3) RETURNING title, owner_bot_id, reviewer_bot_id, status, due_at`, [taskId, at, ACTIVE])).rows[0];
  if (!t) return;
  await db.query(`UPDATE worker_sessions SET status = 'queued' WHERE task_id = $1 AND status = 'running'`, [taskId]);
  for (const b of [t.owner_bot_id, t.reviewer_bot_id]) if (b) await db.query(`UPDATE manager_bots SET activity = 'idle', activity_label = NULL, activity_target = NULL WHERE id = $1 AND activity IN ('working', 'visiting')`, [b]);
  if (!first) return;
  // 같은 일로 여섯 시간 안에 이미 알렸으면 또 말하지 않는다
  if ((await db.query(`SELECT 1 FROM bot_messages WHERE task_id = $1 AND author = 'system' AND created_at > now() - interval '6 hours' LIMIT 1`, [taskId])).rowCount) return;
  const sc = (await db.query<{ a: number; b: number }>(`SELECT count(*) FILTER (WHERE status IN ('written', 'ok'))::int AS a, count(*)::int AS b FROM doc_sections WHERE task_id = $1`, [taskId])).rows[0];
  const prog = sc.b ? tx(" 지금까지 절 {0}/{1}개를 썼고 모두 저장돼 있어요.", [sc.a, sc.b]) : "";
  const late = t.due_at && at > new Date(t.due_at) ? tx(" 기한({0})보다 늦어질 것 같아요.", [when(t.due_at)]) : "";
  await tell(db, tenantId, (status === 429 ? tx("\"{0}\"은 오늘 쓸 무료 사용량을 다 써서 {1}에 이어서 할게요. 따로 말씀하지 않으셔도 돼요.", [t.title, when(at)])
    : tx("무료 AI가 모두 쉬는 중이라 \"{0}\"은 {1}에 이어서 할게요. 따로 말씀하지 않으셔도 돼요.", [t.title, when(at)])) + prog + late, taskId, "system");
}

// ───────── 대화로 하는 말: "진행해", "취소해", "기한을 1월 3일로" (AI 없이) ─────────
const YES = /^(네|넵|예|응|ㅇㅇ|그래|좋아|좋습니다|오케이|ok(ay)?|yes|go|확인|승인|진행|시작|이대로|그대로)(요|해|하|합|할|$|[\s,.!~])/i;
const WORK = /(만들|써\s?줘|작성|조사|정리|분석|찾아|알려)/;
const STOP = /(취소|중단|그만\s*(해|둬|하)|멈춰|하지\s*마|cancel|stop)/i;
/** 처리했으면 true */
export async function quickReply({ db, tenantId }: Ctx, leadId: string, text: string): Promise<boolean> {
  const t = text.trim();
  if (t.length > 60) return false;
  const prop = (await db.query<{ id: string }>(`SELECT id FROM tasks WHERE plan_state = 'proposed' AND status = 'queued' AND id = group_id
    ORDER BY ($1::bigint IS NOT NULL AND (topic = $1 OR id = (SELECT task_id FROM bot_messages WHERE id = $1))) DESC, created_at DESC LIMIT 1`, [currentTopic()])).rows[0];
  const stop = STOP.test(t) && !/(취소\s*(규정|정책|환불|수수료|버튼|기능|안내|문구|율)|일정|미팅|회의|약속|예약|반복)/.test(t) && !WORK.test(t);
  if (prop && !stop) {
    const pages = parsePages(t), due = parseDue(t) ?? parseDue(`${t.replace(/(으로|로|에)?\s*(바꿔|변경|늦춰|당겨|미뤄|해)[\s\S]*$/, "").replace(/^기한[은을]?\s*/, "")}까지`);
    if ((pages || due) && /(바꿔|변경|늦춰|당겨|미뤄|까지|줄여|늘려|으로|로)/.test(t)) {
      const p = await replan(db, tenantId, prop.id, { pages, due });
      if (p) { await say(db, tenantId, leadId, planText(p), prop.id); return true; }
    }
    if (t.length <= 24 && YES.test(t) && !WORK.test(t)) return acceptPlan(db, tenantId, prop.id);
  }
  if (!stop) return false;
  const groups = (await db.query<{ id: string; title: string; here: boolean }>(
    `SELECT DISTINCT ON (COALESCE(group_id, id)) COALESCE(group_id, id) AS id, title,
            ($2::bigint IS NOT NULL AND (topic = $2 OR COALESCE(group_id, id) = (SELECT COALESCE(x.group_id, x.id) FROM bot_messages m JOIN tasks x ON x.id = m.task_id WHERE m.id = $2))) AS here
       FROM tasks WHERE status = ANY($1) AND (dispatched OR plan_state = 'proposed') ORDER BY COALESCE(group_id, id), stage`, [ACTIVE, currentTopic()])).rows;
  if (!groups.length) { await say(db, tenantId, leadId, tx("지금 하고 있는 일이 없어서 취소할 것도 없어요.")); return true; }
  const named = groups.filter((g) => g.title.split(/\s+/).some((w) => w.length >= 2 && t.includes(w)));
  const pick = /(모두|전부|다 취소|싹)/.test(t) ? groups : named.length === 1 ? named : groups.filter((g) => g.here).length === 1 ? groups.filter((g) => g.here) : groups.length === 1 ? groups : /^(방금|이거|그거|그 일)/.test(t) && prop ? groups.filter((g) => g.id === prop.id) : [];
  if (!pick.length) {
    await say(db, tenantId, leadId, tx("지금 하는 일이 {0}개예요: {1}. 어떤 일을 취소할지 이름을 넣어 말씀해 주시거나, 작업 탭에서 [작업 취소]를 눌러 주세요.", [groups.length, groups.map((g) => `"${g.title}"`).join(", ")]));
    return true;
  }
  for (const g of pick) await cancelAndTell(db, tenantId, g.id, true);
  return true;
}
export async function cancelAndTell(db: PoolClient, tenantId: string, id: string, all: boolean) {
  const hit = await cancelTasks(db, tenantId, id, all);
  if (!hit.length) return 0;
  const name = hit.length > 1 ? tx("\"{0}\" 외 {1}개", [hit[0].title, hit.length - 1]) : `"${hit[0].title}"`;
  await tell(db, tenantId, tx("{0} 작업을 취소했어요. 이미 끝난 결과물은 그대로 있어요. 다시 하고 싶으면 작업 탭에서 [다시 하기]를 눌러 주세요.", [name]), hit[0].id);
  await log(db, tenantId, null, tx("작업 취소: {0}", [name]));
  const lead = await getLead(db);
  if (lead && (lead.activity === "awaiting_approval")) await setActivity(db, lead.id, "idle");
  return hit.length;
}
