import type { PoolClient } from "pg";
import { CHECKER_RE, REVIEWER_RE } from "../org/types";
import { guideBlock } from "../guide";
import type { BotRow } from "./office";

/** 엔진 여러 파일이 같이 쓰는 조각 */
export type Ctx = { db: PoolClient; tenantId: string; /** 같은 쪽지를 몇 번째 꺼냈는지 (2 이상이면 앞번에 도중에 끊긴 것) */ attempt?: number };
export type Tier = "reasoning" | "coding" | "light";
export const clean = (s: string) => s.replace(/[\[\]]/g, "").trim() || "작업";
export const isReviewer = (m: BotRow) => REVIEWER_RE.test(`${m.field ?? ""} ${m.title}`);
/** 채점·평가가 아니라 '우리 팀 결과물 검수'가 맡은 일인 사람 */
export const isChecker = (m: BotRow) => CHECKER_RE.test(`${m.field ?? ""} ${m.title}`);
export const note = (db: PoolClient, tenantId: string, session: string, text: string, type = "note") =>
  db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,$3,$4)`, [tenantId, session, type, { text }]);

/** 긴 문서의 설계도 (tasks.doc) */
export type Chapter = { title: string; points: string; chars: number; split: boolean };
export type DocMeta = { title?: string; facts?: string[]; chapters?: Chapter[]; web?: string; sources?: { title: string; url: string }[]; memory?: string; researched?: boolean; fix?: string | null };

/**
 * 아직 해도 되는 일인지: AI 답을 기다리는 사이 대표가 취소했거나 세션이 닫혔으면 gone,
 * 정해 둔 AI 사용량을 넘겨 DB가 세션을 끝냈으면 budget
 */
export async function alive(db: PoolClient, taskId: string, session: string): Promise<"ok" | "gone" | "budget"> {
  const r = (await db.query<{ t: string; s: string | null }>(
    `SELECT t.status AS t, (SELECT status FROM worker_sessions WHERE id = $2) AS s FROM tasks t WHERE t.id = $1`, [taskId, session])).rows[0];
  if (!r || ["cancelled", "done", "failed"].includes(r.t) || !r.s || r.s === "failed") return "gone";
  return r.s === "killed_budget" ? "budget" : "ok";
}

/** 대표(사용자) 소개 — 팀장·팀원이 '누구를 위해 일하는지' 알게 하는 맥락 */
export async function ownerContext(db: PoolClient) {
  const p = (await db.query<{ owner_profile: { name?: string; role?: string; about?: string } }>(`SELECT owner_profile FROM tenants`)).rows[0]?.owner_profile ?? {};
  const parts = [p.name && `이름: ${p.name}`, p.role && `직함: ${p.role}`, p.about && `소개: ${p.about}`].filter(Boolean);
  return (parts.length ? `\n\n## 대표(사용자) 정보\n${parts.join("\n")}` : "") + (await ownRules(db)) + (await guideBlock(db));
}
/** 검수자에게는 프로젝트가 무엇인지만 알려 준다. 길잡이의 '놓치기 쉬운 것'까지 주면 이 작업과 상관없는 것을 요구한다 */
export async function projectLine(db: PoolClient) {
  const t = (await db.query<{ name: string; goal: string | null }>(`SELECT name, goal FROM tenants`)).rows[0];
  return t?.goal ? `\n\n## 이 프로젝트 (참고만, 검수 기준이 아님)\n이름: ${t.name}\n목표: ${t.goal.slice(0, 300)}` : "";
}
/** 대표가 직접 정한 규칙: 팀장·팀원·검수자 모두에게 준다 */
export async function ownRules(db: PoolClient) {
  const c = (await db.query<{ custom_rules: string[] }>(`SELECT custom_rules FROM org_rules WHERE is_active`)).rows[0]?.custom_rules ?? [];
  return c.length ? `\n\n## 대표가 정한 우리 팀 규칙 (모든 일에서 꼭 지킨다)\n${c.map((x) => `- ${x}`).join("\n")}` : "";
}
export type TaskRow = {
  id: string; title: string; brief: string; status: string; owner_bot_id: string; model_tier: Tier; round_trips: number;
  approval_kind: string | null; approval_summary: string | null; feedback: string | null; project: string;
  depends_on: string | null; reviewer_bot_id: string | null; dispatched: boolean; file_ids: string[]; after_ids: string[]; group_id: string | null;
  pages: number; due_at: string | null; start_at: string | null; source: string; plan_state: string | null; doc: DocMeta | null;
};
export async function getTask(db: PoolClient, id: string) {
  const { rows } = await db.query<TaskRow>(
    `SELECT t.*, p.name AS project FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1`, [id]);
  return rows[0] ?? null;
}

