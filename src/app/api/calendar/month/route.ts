import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";
import { fromKst, occurrences } from "@/lib/schedule";

/** 캘린더 탭: 한 달(앞뒤 한 주 포함)의 작업 기한·예약·반복 업무·일정을 한 번에 */
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const m = (new URL(req.url).searchParams.get("m") ?? "").match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
    if (!m) throw new HttpError(400, "어느 달인지 알 수 없어요.");
    const from = new Date(fromKst(+m[1], +m[2], 1).getTime() - 7 * 86400000), to = new Date(fromKst(+m[1], +m[2] + 1, 1).getTime() + 7 * 86400000);
    return withTenant(s.tenantId, async (db) => {
      // 같이 맡긴 단계들은 일정 하나로 (담당자는 모두 모아서)
      const tasks = (await db.query(
        `SELECT COALESCE(t.group_id, t.id) AS id, (array_agg(t.title ORDER BY t.stage, t.created_at))[1] AS title, max(t.due_at) AS due_at, min(t.start_at) AS start_at, max(t.resume_at) AS resume_at,
                max(t.plan->>'deadline') AS deadline, max(t.plan->>'deadline_from') AS deadline_from, bool_or(t.plan_state = 'proposed') AS proposed,
                count(*)::int AS steps, count(*) FILTER (WHERE t.status = 'done')::int AS done, array_agg(t.status) AS statuses, array_agg(DISTINCT b.name) AS owners
           FROM tasks t JOIN manager_bots b ON b.id = t.owner_bot_id GROUP BY 1
         HAVING max(t.due_at) BETWEEN $1 AND $2 OR min(t.start_at) BETWEEN $1 AND $2 OR max((t.plan->>'deadline')::timestamptz) BETWEEN $1 AND $2
          ORDER BY max(t.due_at) NULLS LAST LIMIT 300`, [from, to])).rows;
      const events = (await db.query(`SELECT id, title, starts_at, minutes, note, created_by FROM calendar_events WHERE starts_at BETWEEN $1 AND $2 ORDER BY starts_at LIMIT 300`, [from, to])).rows;
      const routines = (await db.query(
        `SELECT r.id, r.text, to_char(r.at_time, 'HH24:MI') AS at_time, r.days, r.month_day, r.enabled, r.last_run_at, b.name AS bot FROM routines r JOIN manager_bots b ON b.id = r.bot_id WHERE b.status = 'active' ORDER BY r.at_time`)).rows;
      const now = new Date();
      const runs = routines.filter((r) => r.enabled).flatMap((r) => occurrences({ days: r.days, at: r.at_time, monthDay: r.month_day }, now > from ? now : from, to, 60).map((d) => ({ routine: r.id, at: d.toISOString() })));
      return { tasks, events, routines, runs };
    });
  });
}
