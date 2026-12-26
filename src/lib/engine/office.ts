import type { PoolClient } from "pg";
import type { Extra } from "../guide-text";
import { currentTopic } from "./topic";

export type Activity = "offline" | "arriving" | "idle" | "working" | "visiting" | "meeting" | "awaiting_approval" | "leaving";

/** 아바타 상태 바꾸기 — 오피스 화면은 이 값을 보고 아바타를 움직인다 */
export async function setActivity(db: PoolClient, botId: string, activity: Activity, label: string | null = null, target: string | null = null) {
  await db.query(
    `UPDATE manager_bots SET activity = $2, activity_label = $3, activity_target = $4, activity_at = now() WHERE id = $1`,
    [botId, activity, label, target]);
}

export async function say(db: PoolClient, tenantId: string, botId: string, content: string, taskId: string | null = null, author: "bot" | "system" = "bot", extra: Extra | null = null) {
  // 답글에서 시작한 일의 보고는 그 주제로 돌아간다
  await db.query(`INSERT INTO bot_messages (tenant_id, bot_id, author, content, task_id, extra, topic) VALUES ($1,$2,$3,$4,$5,$6, COALESCE($7::bigint, (SELECT topic FROM tasks WHERE id = $5)))`,
    [tenantId, botId, author, content, taskId, extra && JSON.stringify(extra), currentTopic()]);
}

/** 대표에게 알리기: 대표는 팀장하고만 대화하므로 모든 보고는 팀장 대화방으로 간다 */
export async function tell(db: PoolClient, tenantId: string, content: string, taskId: string | null = null, author: "bot" | "system" = "bot", extra: Extra | null = null) {
  const lead = await getLead(db);
  if (lead) await say(db, tenantId, lead.id, content, taskId, author, extra);
}

export async function log(db: PoolClient, tenantId: string, botId: string | null, text: string) {
  await db.query(`INSERT INTO activity_log (tenant_id, bot_id, text) VALUES ($1,$2,$3)`, [tenantId, botId, text]);
}

export type BotRow = {
  id: string; name: string; title: string; mission: string; model_tier: "reasoning" | "coding" | "light";
  soul_md: string; is_system: boolean; activity: Activity; responsibilities: string[]; out_of_scope: string[];
  role: "lead" | "member" | "hr"; field: string | null; parent_id: string | null; desk: number;
  doc_template?: string | null; template_file_id?: string | null;
};

export async function getBot(db: PoolClient, id: string) {
  const { rows } = await db.query<BotRow>(`SELECT * FROM manager_bots WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function activeBots(db: PoolClient) {
  const { rows } = await db.query<BotRow>(`SELECT * FROM manager_bots WHERE status = 'active' ORDER BY is_system DESC, desk`);
  return rows;
}

export async function getLead(db: PoolClient) {
  const { rows } = await db.query<BotRow>(`SELECT * FROM manager_bots WHERE status = 'active' AND role = 'lead' ORDER BY desk LIMIT 1`);
  return rows[0] ?? null;
}

export async function teamMembers(db: PoolClient) {
  const { rows } = await db.query<BotRow>(`SELECT * FROM manager_bots WHERE status = 'active' AND role = 'member' ORDER BY desk`);
  return rows;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
