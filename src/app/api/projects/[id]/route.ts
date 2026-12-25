import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { deleteProject, listProjects } from "@/lib/projects";

type P = { params: Promise<{ id: string }> };
/** 내 프로젝트가 맞는지 확인하고 돌려준다 (남의 것이면 '없음') */
async function mine({ params }: P) {
  const s = await requireUser();
  const { id } = await params;
  const p = (await listProjects(s)).find((x) => x.id === id);
  if (!p) throw new HttpError(404, "프로젝트를 찾을 수 없어요.");
  return { s, p };
}

// 목록에서 눌렀을 때 보여 줄 정보: 팀, 진행 중인 일, 최근 결과물, 결재
export async function GET(_: Request, ctx: P) {
  return handle(async () => {
    const { p } = await mine(ctx);
    const more = await withTenant(p.id, async (db) => ({
      team: (await db.query(`SELECT id, name, field, mission, avatar, role FROM manager_bots WHERE status = 'active' AND NOT is_system ORDER BY role = 'lead' DESC, desk`)).rows,
      tasks: (await db.query(`SELECT t.id, t.title, t.status, b.name AS owner FROM tasks t JOIN manager_bots b ON b.id = t.owner_bot_id
                               WHERE t.status IN ('queued','in_progress','in_review','awaiting_approval') ORDER BY t.updated_at DESC LIMIT 5`)).rows,
      results: (await db.query(`SELECT DISTINCT ON (t.id) d.id, t.title, b.name AS owner, t.updated_at FROM deliverables d JOIN tasks t ON t.id = d.task_id
                                JOIN manager_bots b ON b.id = t.owner_bot_id WHERE t.status = 'done' ORDER BY t.id, d.version DESC`)).rows
        .sort((a, b) => +b.updated_at - +a.updated_at).slice(0, 5),
      files: (await db.query<{ n: number }>(`SELECT count(*)::int n FROM tenant_files`)).rows[0].n,
      routines: (await db.query<{ n: number }>(`SELECT count(*)::int n FROM routines`)).rows[0].n,
    }));
    return { ...p, ...more };
  });
}

const Patch = z.object({ name: z.string().trim().min(1).max(40).optional(), goal: z.string().trim().min(2).max(1500).optional() });
// 이름·목표 고치기
export async function PATCH(req: Request, ctx: P) {
  return handle(async () => {
    const { p } = await mine(ctx);
    const b = await body(req, Patch);
    await withTenant(p.id, (db) => db.query(`UPDATE tenants SET name = COALESCE($1, name), goal = COALESCE($2, goal)`, [b.name ?? null, b.goal ?? null]));
    return { ok: true };
  });
}

// 프로젝트 지우기 (되돌릴 수 없음)
export async function DELETE(_: Request, ctx: P) {
  return handle(async () => {
    const { s, p } = await mine(ctx);
    if (!(await deleteProject(s, p.id))) throw new HttpError(403, "프로젝트를 만든 사람만 지울 수 있어요.");
    return { ok: true };
  });
}
