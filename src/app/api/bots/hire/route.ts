import { tx } from "@/lib/i18n";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { log, tell } from "@/lib/engine/office";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";
import { refreshSouls } from "@/lib/org/apply";

const Body = z.object({
  name: z.string().trim().min(1).max(20),
  field: z.string().trim().min(1).max(20),
  role: z.string().trim().min(1).max(60),
  model_tier: z.enum(["reasoning", "coding", "light"]),
  days: z.number().int().min(1).max(365).nullable().optional(), // 비우면 정규 팀원
});

// 인사팀이 팀원을 채용 → 바로 출근. 되돌릴 수 있는 일이라 결재 없음. (내보내기는 결재 필요)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (b.name === "아틀라스") throw new HttpError(409, "다른 이름을 골라 주세요.");
    return withTenant(s.tenantId, async (db) => {
      const exists = (await db.query(`SELECT 1 FROM manager_bots WHERE name = $1 AND status = 'active'`, [b.name])).rows[0];
      if (exists) throw new HttpError(409, "같은 이름의 팀원이 이미 있어요.");
      const lead = (await db.query(`SELECT id FROM manager_bots WHERE role = 'lead' AND status = 'active' LIMIT 1`)).rows[0];
      if (!lead) throw new HttpError(409, "먼저 팀을 만들어 주세요.");
      const desk = (await db.query(`SELECT COALESCE(MAX(desk), 0) + 1 AS d FROM manager_bots WHERE status = 'active' AND role = 'member'`)).rows[0].d;
      const contract = b.days ? true : false;
      const bot = (await db.query<{ id: string }>(
        `INSERT INTO manager_bots (tenant_id, name, title, mission, responsibilities, out_of_scope, model_tier, soul_md, role, field, parent_id,
                                   employment, contract_project, contract_until, avatar, desk, activity, activity_at)
         VALUES ($1,$2,$3,$4,$5,'{}',$6,'', 'member', $7, $8, $9, $10, CASE WHEN $11::int IS NULL THEN NULL ELSE current_date + $11::int END, $12, $13, 'arriving', now())
         ON CONFLICT (tenant_id, name) DO UPDATE SET title = EXCLUDED.title, mission = EXCLUDED.mission, role = 'member', field = EXCLUDED.field,
           parent_id = EXCLUDED.parent_id, model_tier = EXCLUDED.model_tier, status = 'active', employment = EXCLUDED.employment,
           contract_project = EXCLUDED.contract_project, contract_until = EXCLUDED.contract_until, desk = EXCLUDED.desk,
           activity = 'arriving', activity_at = now(), retired_at = NULL
         RETURNING id`,
        [s.tenantId, b.name, tx("{0} 담당", [b.field]), b.role, [b.role], b.model_tier, b.field, lead.id, contract ? "contract" : "permanent",
         contract ? b.field : null, b.days ?? null, (desk * 5 + 3) % 11, desk])).rows[0];
      await refreshSouls(db);
      await tell(db, s.tenantId, tx("인사팀: {0} 담당 {1} 님이 {2}팀에 들어왔어요. 곧 출근해요.", [b.field, b.name, contract ? tx("{0}일 계약으로 ", [b.days]) : ""]), null, "system");
      await log(db, s.tenantId, bot.id, tx("인사팀: {0}({1}) 채용", [b.name, b.field]));
      await enqueue(db, s.tenantId, "bot.settle", { botId: bot.id, expect: "arriving" }, 4);
      return { id: bot.id };
    });
  });
}
