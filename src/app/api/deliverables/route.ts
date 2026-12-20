import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle } from "@/lib/http";

// 결과물 모음: 모든 팀장의 결과물을 최신순으로
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({
      deliverables: (await db.query(
        `SELECT d.id, d.title, d.version, d.created_at, t.status AS task_status, t.source, b.name AS owner, b.avatar, p.name AS project
           FROM deliverables d JOIN tasks t ON t.id = d.task_id JOIN manager_bots b ON b.id = t.owner_bot_id JOIN projects p ON p.id = t.project_id
          ORDER BY d.created_at DESC LIMIT 100`)).rows,
    }));
  });
}
