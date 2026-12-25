import { tx } from "@/lib/i18n";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { startTask } from "@/lib/engine/handlers";
import { log } from "@/lib/engine/office";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({
  title: z.string().trim().min(2).max(40),
  brief: z.string().trim().max(2000).optional().default(""),
  ownerId: z.uuid(),
  reviewerId: z.uuid().nullable().optional(),
  dependsOn: z.uuid().nullable().optional(),
  start: z.boolean().optional().default(false),
});

// 작업 직접 추가 (담당 팀원 · 확인할 사람 · 앞 작업 연결)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (b.reviewerId && b.reviewerId === b.ownerId) throw new HttpError(400, "만드는 팀원과 확인하는 사람은 달라야 해요.");
    return withTenant(s.tenantId, async (db) => {
      const owner = (await db.query(`SELECT id, name, model_tier FROM manager_bots WHERE id = $1 AND status = 'active' AND role = 'member'`, [b.ownerId])).rows[0];
      if (!owner) throw new HttpError(404, "담당 팀원을 찾을 수 없어요.");
      const pr = await db.query<{ id: string }>(
        `INSERT INTO projects (tenant_id, name) VALUES ($1, $2) ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [s.tenantId, tx("보드")]);
      const t = (await db.query<{ id: string }>(
        `INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title, brief, model_tier, status, dispatched, depends_on, reviewer_bot_id, source)
         VALUES ($1,$2,$3,$4,$5,$6,'queued',false,$7,$8,'board') RETURNING id`,
        [s.tenantId, pr.rows[0].id, owner.id, b.title, b.brief || tx("목표: {0}\n완료 기준: 바로 검토할 수 있는 초안 1부", [b.title]), owner.model_tier, b.dependsOn ?? null, b.reviewerId ?? null])).rows[0];
      await log(db, s.tenantId, owner.id, tx("새 작업: \"{0}\" ({1})", [b.title, owner.name]));
      const state = b.start ? await startTask(db, s.tenantId, t.id) : "ready";
      return { id: t.id, state };
    });
  });
}
