import { tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { startTask } from "@/lib/engine/handlers";
import { log, tell } from "@/lib/engine/office";
import { body, handle, HttpError } from "@/lib/http";
import { RECIPES, planRecipe } from "@/lib/org/recipes";

const Body = z.object({ recipeId: z.string().max(40), topic: z.string().trim().max(100).optional().default("") });

// 업무 레시피: 여러 팀원이 이어서 하는 카드 묶음을 한 번에 만든다. 첫 카드는 바로 시작, 나머지는 앞 카드가 끝나면 자동 시작.
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    const r = RECIPES.find((x) => x.id === b.recipeId);
    if (!r) throw new HttpError(404, "레시피를 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const bots = (await db.query(`SELECT id, name, title, is_system, role, field, model_tier, activity FROM manager_bots WHERE status = 'active'`)).rows;
      const plan = planRecipe(r, bots);
      if (plan.some((p) => !p.bot)) throw new HttpError(409, "이 레시피를 맡을 팀원이 없어요.");
      const rules = (await db.query<{ approval_kinds: string[] }>(`SELECT approval_kinds FROM org_rules WHERE is_active`)).rows[0];
      const pr = await db.query<{ id: string }>(
        `INSERT INTO projects (tenant_id, name) VALUES ($1, $2) ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [s.tenantId, r.name.slice(0, 30)]);
      let prev: string | null = null; const ids: string[] = [];
      for (const p of plan) {
        const approval = p.approval && rules?.approval_kinds.includes(p.approval) ? p.approval : null;
        const title = b.topic ? `${p.title} — ${b.topic}`.slice(0, 40) : p.title;
        const brief = `${p.brief}${b.topic ? tx("\n주제: {0}", [b.topic]) : ""}`;
        const id: string = (await db.query<{ id: string }>(
          `INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title, brief, model_tier, status, dispatched, depends_on, approval_kind, approval_summary, source)
           VALUES ($1,$2,$3,$4,$5,$6,'queued',true,$7,$8,$9,'recipe') RETURNING id`,
          [s.tenantId, pr.rows[0].id, p.bot!.id, title, brief, p.tier, prev, approval, approval ? p.approvalSummary : null])).rows[0].id;
        ids.push(id); prev = id;
      }
      await log(db, s.tenantId, null, tx("레시피 \"{0}\" 시작: {1}", [r.name, plan.map((p) => p.bot!.name).join(" → ")]));
      await tell(db, s.tenantId, tx("\"{0}\"{1}{2} 시작할게요. {3} 순서로 이어서 해요.", [r.name, b.topic ? ` (${b.topic})` : "", josa(b.topic ? ")" : r.name, "을/를").slice(-1), plan.map((p) => `${p.bot!.name}(${(p.bot as { field?: string }).field ?? ""})`).join(" → ")]), ids[0]);
      await startTask(db, s.tenantId, ids[0]);
      return { ids };
    });
  });
}
