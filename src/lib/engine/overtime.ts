import { tx } from "@/lib/i18n";
import { quoted } from "@/lib/ko";
import { minutesText } from "@/lib/minutes";
import type { PoolClient } from "pg";
import { log, tell } from "./office";

/** 시간을 재는 쪽지: 만들기, 긴 문서 쓰기, 검수. 기다리거나 쉬는 동안은 쪽지가 돌지 않아서 세지 않는다 */
export const TIMED_JOBS = ["worker.run", "doc.step", "review.run"];
/** 제한 없음일 때 바깥 도구(플러그인) 한 번을 기다리는 시간 */
const TOOL_MINUTES = 240;

/** 이 작업에 쓸 수 있는 시간(분). 팀원에게 따로 정한 값이 팀 설정보다 먼저다. null = 제한 없음 */
export async function limitOf(db: PoolClient, taskId: string): Promise<number | null> {
  const r = (await db.query<{ m: number | null }>(
    `SELECT COALESCE(b.task_minutes, (SELECT task_minutes FROM org_rules WHERE is_active)) AS m FROM tasks t JOIN manager_bots b ON b.id = t.owner_bot_id WHERE t.id = $1`, [taskId])).rows[0];
  return r?.m || null;
}
/** 바깥 도구가 일을 끝낼 때까지 기다릴 시간(밀리초) */
export const toolWait = async (db: PoolClient, taskId: string) => ((await limitOf(db, taskId)) ?? TOOL_MINUTES) * 60_000;

/** 일한 시간을 더하고, 정한 시간을 넘었으면 멈춘다. 멈췄으면 true */
export async function addWork(db: PoolClient, tenantId: string, taskId: string, seconds: number): Promise<boolean> {
  const t = (await db.query<{ title: string; status: string; worked: number; owner_bot_id: string; reviewer_bot_id: string | null }>(
    `UPDATE tasks SET worked_seconds = worked_seconds + $2 WHERE id = $1 RETURNING title, status, worked_seconds AS worked, owner_bot_id, reviewer_bot_id`, [taskId, Math.max(0, Math.round(seconds))])).rows[0];
  if (!t || !["queued", "in_progress", "in_review"].includes(t.status)) return false;
  const max = await limitOf(db, taskId);
  if (!max || t.worked < max * 60) return false;
  await db.query(`UPDATE tasks SET status = 'failed', resume_at = NULL, updated_at = now() WHERE id = $1`, [taskId]);
  await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = $1 AND status IN ('running', 'queued')`, [taskId]);
  await db.query(`UPDATE jobs SET status = 'done', last_error = 'overtime' WHERE status = 'queued' AND payload->>'taskId' = $1`, [taskId]);
  await db.query(`UPDATE manager_bots b SET activity = 'idle', activity_label = NULL, activity_target = NULL, activity_at = now()
     WHERE b.id = ANY($1::uuid[]) AND b.activity IN ('working', 'visiting') AND NOT EXISTS (SELECT 1 FROM worker_sessions w WHERE w.manager_bot_id = b.id AND w.status = 'running')`,
    [[t.owner_bot_id, t.reviewer_bot_id].filter(Boolean)]);
  await tell(db, tenantId, tx("{0} 정한 시간({1})을 다 써서 멈췄어요. 더 보기 › 비용·안전에서 시간을 늘린 뒤 작업 탭에서 [다시 하기]를 눌러 주세요.", [quoted(t.title, "은/는"), minutesText(max)]), taskId, "system");
  await log(db, tenantId, t.owner_bot_id, tx("\"{0}\" 시간 제한으로 멈춤", [t.title]));
  return true;
}
