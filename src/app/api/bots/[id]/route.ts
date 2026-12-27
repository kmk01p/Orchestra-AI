import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { refreshSouls } from "@/lib/org/apply";
import { tx } from "@/lib/i18n";
import { MAX_LOOK } from "@/lib/avatar-look";
import { MAX_MINUTES, MIN_TASK_MINUTES } from "@/lib/minutes";
import { TEMPLATE_MAX } from "@/lib/doc-templates";

type P = { params: Promise<{ id: string }> };

// 팀원(또는 팀장) 상세: 프로필, 최근 작업 세션(로그), 결과물
export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "팀원을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT id, name, title, mission, model_tier, role, field, avatar, activity, activity_label, employment,
                                          contract_project, contract_until::text, soul_md, soul_extra, hired_at, task_minutes, (SELECT task_minutes FROM org_rules WHERE is_active) AS team_minutes, doc_template, template_file_id,
                                          (SELECT name FROM tenant_files f WHERE f.id = template_file_id) AS template_file_name FROM manager_bots WHERE id = $1`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "팀원을 찾을 수 없어요.");
      const sessions = (await db.query(
        `SELECT w.id, w.label, w.purpose, w.status, w.model, w.tokens_used, w.token_budget, w.created_at,
                COALESCE((SELECT json_agg(json_build_object('type', e.type, 'content', COALESCE(e.content->>'text', e.content::text), 'at', e.created_at) ORDER BY e.id)
                            FROM session_events e WHERE e.worker_session_id = w.id), '[]') AS events
           FROM worker_sessions w WHERE w.manager_bot_id = $1 ORDER BY w.created_at DESC LIMIT 15`, [id])).rows;
      const deliverables = (await db.query(
        `SELECT d.id, d.title, d.version, d.created_at, t.status AS task_status FROM deliverables d JOIN tasks t ON t.id = d.task_id
          WHERE t.owner_bot_id = $1 ORDER BY d.created_at DESC LIMIT 20`, [id])).rows;
      const stats = (await db.query(`SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status NOT IN ('done','failed','cancelled'))::int AS open
                                       FROM tasks WHERE owner_bot_id = $1`, [id])).rows[0];
      return { bot, sessions, deliverables, stats };
    });
  });
}

const Patch = z.object({
  name: z.string().trim().min(1).max(20).optional(),
  field: z.string().trim().min(1).max(20).optional(),
  mission: z.string().trim().min(1).max(200).optional(),
  model_tier: z.enum(["reasoning", "coding", "light"]).optional(),
  soul_extra: z.string().max(1500).optional(),
  // 작업 시간 제한(분): null = 팀 설정대로, 0 = 제한 없음
  task_minutes: z.union([z.literal(0), z.number().int().min(MIN_TASK_MINUTES).max(MAX_MINUTES)]).nullable().optional(),
  // 모습 (0~ : 기본·고른 모습). 사진은 /photo 로 올린다
  avatar: z.number().int().min(0).max(MAX_LOOK).optional(),
  // 문서 양식: 글로 쓰거나 올린 파일 하나를 고른다 (null = 없애기)
  doc_template: z.string().max(TEMPLATE_MAX).nullable().optional(),
  template_file_id: z.uuid().nullable().optional(),
});

// 프로필 고치기 → SOUL.md 자동 재생성 (되돌릴 수 있는 일이라 결재 없이 바로 반영)
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "팀원을 찾을 수 없어요.");
    const b = await body(req, Patch);
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT * FROM manager_bots WHERE id = $1 AND status = 'active'`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "팀원을 찾을 수 없어요.");
      if (bot.role === "hr") throw new HttpError(400, "인사팀 아틀라스는 고칠 수 없어요.");
      if (b.name && b.name !== bot.name) {
        const dup = (await db.query(`SELECT 1 FROM manager_bots WHERE name = $1 AND id <> $2`, [b.name, id])).rows[0];
        if (dup || b.name === "아틀라스") throw new HttpError(409, "같은 이름이 이미 있어요.");
      }
      const field = bot.role === "member" ? (b.field ?? bot.field) : null;
      await db.query(`UPDATE manager_bots SET name = $2, field = $3, title = $4, mission = $5, model_tier = $6, soul_extra = $7 WHERE id = $1`,
        [id, b.name ?? bot.name, field, bot.role === "member" ? tx("{0} 담당", [field]) : bot.title, b.mission ?? bot.mission, b.model_tier ?? bot.model_tier,
         b.soul_extra !== undefined ? b.soul_extra.trim() : bot.soul_extra]);
      if (b.task_minutes !== undefined) await db.query(`UPDATE manager_bots SET task_minutes = $2 WHERE id = $1`, [id, b.task_minutes]);
      if (b.avatar !== undefined) {
        // 모습을 고르면 올렸던 사진은 지운다
        await db.query(`UPDATE manager_bots SET avatar = $2 WHERE id = $1`, [id, b.avatar]);
        await db.query(`DELETE FROM bot_photos WHERE bot_id = $1`, [id]);
      }
      if (b.template_file_id) {
        const f = (await db.query(`SELECT 1 FROM tenant_files WHERE id = $1`, [b.template_file_id])).rows[0];
        if (!f) throw new HttpError(404, "양식 파일을 찾을 수 없어요.");
      }
      if (b.doc_template !== undefined) await db.query(`UPDATE manager_bots SET doc_template = $2 WHERE id = $1`, [id, b.doc_template?.trim() || null]);
      if (b.template_file_id !== undefined) await db.query(`UPDATE manager_bots SET template_file_id = $2 WHERE id = $1`, [id, b.template_file_id]);
      await refreshSouls(db);
      return { ok: true };
    });
  });
}
