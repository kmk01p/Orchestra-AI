import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const CUT = 6000;

// 개발 팀원의 터미널 기록: 샌드박스에서 돌린 명령과 출력 (최근 20번)
export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "팀원을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT id FROM manager_bots WHERE id = $1`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "팀원을 찾을 수 없어요.");
      const runs = (await db.query(
        `SELECT r.id, r.command, r.exit_code, r.timed_out, r.duration_ms, left(r.stdout, ${CUT}) AS stdout, left(r.stderr, ${CUT}) AS stderr,
                length(r.stdout) > ${CUT} OR length(r.stderr) > ${CUT} AS cut, r.files, r.error, r.created_at,
                t.title AS task_title, d.version
           FROM sandbox_runs r JOIN tasks t ON t.id = r.task_id LEFT JOIN deliverables d ON d.id = r.deliverable_id
          WHERE t.owner_bot_id = $1 ORDER BY r.created_at DESC LIMIT 20`, [id])).rows;
      // 지금 돌고 있는 세션이 있으면 '실행 중' 줄로 보여 준다
      const live = (await db.query(
        `SELECT w.label, (SELECT e.content->>'text' FROM session_events e WHERE e.worker_session_id = w.id ORDER BY e.id DESC LIMIT 1) AS last
           FROM worker_sessions w WHERE w.manager_bot_id = $1 AND w.status = 'running' ORDER BY w.created_at DESC LIMIT 1`, [id])).rows[0] ?? null;
      return { runs, live };
    });
  });
}
