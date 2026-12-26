import { localConn } from "../ai/local";
import { tx } from "@/lib/i18n";
import type { PoolClient } from "pg";
import { enqueue } from "./queue";
import { log } from "./office";

/** 출근/퇴근: 일하고 있는 팀원은 그대로 두고, 쉬는 팀원만 들어오거나 나간다. 팀장은 대화 창구라 늘 자리에 있다. */
export async function shift(db: PoolClient, tenantId: string, action: "start" | "end") {
  const from = action === "start" ? "offline" : "idle";
  const to = action === "start" ? "arriving" : "leaving";
  const { rows } = await db.query<{ id: string }>(
    `UPDATE manager_bots SET activity = $2, activity_label = NULL, activity_target = NULL, activity_at = now()
      WHERE status = 'active' AND activity = $1 AND ${action === "end" ? "role = 'member'" : "role <> 'hr'"} RETURNING id`, [from, to]);
  let i = 0;
  for (const r of rows) await enqueue(db, tenantId, "bot.settle", { botId: r.id, expect: to }, 4 + i++ * 0.5);
  await log(db, tenantId, null, action === "start" ? tx("인사팀: 모두 출근") : tx("인사팀: 쉬고 있는 팀원 퇴근"));
  return rows.length;
}

/** 퇴근한 팀원에게 일이 생기면: 인사팀이 바로 다시 출근시킨다. 반환값 = 자리에 앉을 때까지 기다릴 초 */
export async function wakeIfAway(db: PoolClient, tenantId: string, bot: { id: string; name: string; activity: string }) {
  if (bot.activity !== "offline" && bot.activity !== "leaving") return 0;
  await db.query(`UPDATE manager_bots SET activity = 'arriving', activity_label = NULL, activity_target = NULL, activity_at = now() WHERE id = $1`, [bot.id]);
  await enqueue(db, tenantId, "bot.settle", { botId: bot.id, expect: "arriving" }, 3.5);
  await log(db, tenantId, bot.id, tx("인사팀: 일이 생겨서 {0} 출근", [bot.name]));
  return 4;
}

export type HrReport = {
  calls: number; cap: number | null; pct: number; offMinutes: number | null; coins: number; tokens: number; ai: number;
  saver: boolean; capped: boolean;
  people: { id: string; name: string; field: string | null; role: string; activity: string; calls: number }[];
};

/** 인사팀 보고서: 오늘 AI 사용량, 누가 많이 썼는지, 누가 출근해 있는지, 절약 규칙 */
export async function hrReport(db: PoolClient): Promise<HrReport> {
  const r = (await db.query(`SELECT r.daily_call_cap AS cap, r.saver_at_pct AS pct, r.auto_offduty_minutes AS off, u.calls, u.credits,
      (SELECT count(*) FROM ai_connections WHERE enabled)::int AS ai,
      (SELECT COALESCE(sum(input_tokens + output_tokens), 0)::int FROM usage_events WHERE created_at > now() - interval '24 hours') AS tokens
      FROM org_rules r CROSS JOIN usage_today u WHERE r.is_active`)).rows[0] ?? { cap: null, pct: 80, off: null, calls: 0, credits: 0, ai: 0, tokens: 0 };
  const people = (await db.query<HrReport["people"][number]>(
    `SELECT b.id, b.name, b.field, b.role, b.activity,
            (SELECT count(*) FROM usage_events e JOIN worker_sessions w ON w.id = e.worker_session_id
              WHERE w.manager_bot_id = b.id AND e.created_at > now() - interval '24 hours')::int AS calls
       FROM manager_bots b WHERE b.status = 'active' AND b.role <> 'hr' ORDER BY b.role = 'lead' DESC, b.desk`)).rows;
  const cap = r.cap as number | null;
  return {
    calls: r.calls, cap, pct: r.pct, offMinutes: r.off, coins: r.credits, tokens: Number(r.tokens), ai: r.ai + ((await localConn()) ? 1 : 0), people,
    saver: !!cap && r.calls >= (cap * r.pct) / 100 && r.calls < cap, capped: !!cap && r.calls >= cap,
  };
}
