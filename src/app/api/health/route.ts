import { VERSION } from "@/lib/version";
import { pool } from "@/lib/db";
import { sandboxHealth } from "@/lib/sandbox";

// 배포 상태 점검용: 웹 서버와 데이터베이스가 살아 있는지 (로드밸런서·Docker healthcheck가 부른다)
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const r = await pool.query<{ jobs: number }>(`SELECT count(*)::int AS jobs FROM jobs WHERE status = 'queued' AND run_at < now() - interval '2 minutes'`);
    return Response.json({ ok: true, db: true, stuck_jobs: r.rows[0].jobs, sandbox: await sandboxHealth(), version: VERSION });
  } catch {
    return Response.json({ ok: false, db: false }, { status: 503 });
  }
}
