import { z } from "zod";
import { defaultLang } from "@/lib/mode";
import { OFFICE_IDS } from "@/lib/office-ids";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle } from "@/lib/http";
import { isLang } from "@/lib/i18n";
import { clearLangCache } from "@/lib/i18n-server";
import { enqueue } from "@/lib/engine/queue";
import { refreshSouls } from "@/lib/org/apply";
import { RulesSchema } from "@/lib/org/rules";

// 내 정보 + 안전 설정(하루 코인 한도, 결재 받을 일, 고치기 횟수)
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => {
      const t = (await db.query(`SELECT owner_profile, language FROM tenants`)).rows[0];
      const r = (await db.query(`SELECT daily_credit_cap, approval_kinds, max_round_trips, auto_offduty_minutes, task_minutes, daily_call_cap, saver_at_pct, session_token_budget, custom_rules FROM org_rules WHERE is_active`)).rows[0] ?? {};
      const u = (await db.query(`SELECT credits, calls FROM usage_today`)).rows[0] ?? { credits: 0, calls: 0 };
      return { owner_profile: t.owner_profile, language: t.language, daily_credit_cap: r.daily_credit_cap ?? null, approval_kinds: r.approval_kinds ?? [], max_round_trips: r.max_round_trips ?? 3,
        auto_offduty_minutes: r.auto_offduty_minutes ?? null, task_minutes: r.task_minutes ?? null, daily_call_cap: r.daily_call_cap ?? null, saver_at_pct: r.saver_at_pct ?? 80, session_token_budget: r.session_token_budget ?? 60000, custom_rules: r.custom_rules ?? [],
        used_today: u.credits, calls_today: u.calls };
    });
  });
}

const Body = z.object({
  office_design: z.enum(OFFICE_IDS).optional(),
  owner_profile: z.object({ name: z.string().trim().max(30), role: z.string().trim().max(40), about: z.string().trim().max(500) }).optional(),
  daily_credit_cap: z.number().int().positive().max(1_000_000).nullable().optional(),
  approval_kinds: z.array(z.enum(["code_merge", "production_deploy", "external_email", "payment", "certificate_issue"])).optional(),
  max_round_trips: RulesSchema.shape.max_round_trips.optional(),
  session_token_budget: RulesSchema.shape.session_token_budget.optional(),
  custom_rules: RulesSchema.shape.custom_rules.optional(),
  auto_offduty_minutes: RulesSchema.shape.auto_offduty_minutes.optional(),
  task_minutes: RulesSchema.shape.task_minutes.optional(),
  daily_call_cap: z.number().int().min(10).max(100000).nullable().optional(),
  saver_at_pct: z.number().int().min(10).max(100).optional(),
  language: z.string().max(10).refine(isLang, "모르는 언어예요.").optional(),
});

export async function PATCH(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.office_design) await db.query(`UPDATE tenants SET office_design = $1`, [b.office_design]);
      if (b.owner_profile) await db.query(`UPDATE tenants SET owner_profile = $1`, [b.owner_profile]);
      if (b.daily_credit_cap !== undefined) await db.query(`UPDATE org_rules SET daily_credit_cap = $1 WHERE is_active`, [b.daily_credit_cap]);
      if (b.approval_kinds) await db.query(`UPDATE org_rules SET approval_kinds = $1 WHERE is_active`, [b.approval_kinds]);
      if (b.max_round_trips) await db.query(`UPDATE org_rules SET max_round_trips = $1 WHERE is_active`, [b.max_round_trips]);
      if (b.session_token_budget) await db.query(`UPDATE org_rules SET session_token_budget = $1 WHERE is_active`, [b.session_token_budget]);
      if (b.custom_rules) await db.query(`UPDATE org_rules SET custom_rules = $1 WHERE is_active`, [b.custom_rules]);
      if (b.max_round_trips || b.session_token_budget) await refreshSouls(db); // 팀 설명서에 적힌 숫자도 맞춘다
      if (b.auto_offduty_minutes !== undefined) await db.query(`UPDATE org_rules SET auto_offduty_minutes = $1 WHERE is_active`, [b.auto_offduty_minutes]);
      if (b.task_minutes !== undefined) await db.query(`UPDATE org_rules SET task_minutes = $1 WHERE is_active`, [b.task_minutes]);
      if (b.daily_call_cap !== undefined) await db.query(`UPDATE org_rules SET daily_call_cap = $1 WHERE is_active`, [b.daily_call_cap]);
      if (b.language) {
        const from = (await db.query<{ language: string }>(`SELECT language FROM tenants`)).rows[0]?.language ?? defaultLang();
        await db.query(`UPDATE tenants SET language = $1`, [b.language]); clearLangCache(s.tenantId);
        // 이미 만든 팀 정보(분야·하는 일·프로젝트·작업 제목)도 새 언어로
        if (from !== b.language) await enqueue(db, s.tenantId, "org.relang", { from, to: b.language }, 0);
      }
      if (b.saver_at_pct) await db.query(`UPDATE org_rules SET saver_at_pct = $1 WHERE is_active`, [b.saver_at_pct]);
      return { ok: true };
    });
  });
}
