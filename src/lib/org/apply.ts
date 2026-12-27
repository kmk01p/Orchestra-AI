import { tx } from "@/lib/i18n";
import type { PoolClient } from "pg";
import { enqueue } from "../engine/queue";
import { ATLAS, leadSoul, memberSoul, rulesMd, withExtra } from "./soul";
import { DEFAULT_RULES, type Rules } from "./rules";
import type { Kind, Org } from "./types";

const AVATARS = [0, 2, 4, 6, 7, 8, 9, 10, 1, 3, 5];

/**
 * 팀 확정: 공통 규칙 + 인사팀 아틀라스 + 팀장 1명 + 분야별 팀원을 DB에 만들고,
 * 모두 '출근' 상태로 바꿔 오피스에 걸어 들어오게 한다.
 */
export async function applyOrg(db: PoolClient, tenantId: string, plan: Org, rules?: Rules) {
  const v = await db.query<{ v: number }>("SELECT COALESCE(MAX(version), 0) + 1 AS v FROM org_rules");
  const prev = (await db.query("SELECT max_round_trips, session_token_budget, approval_kinds, daily_credit_cap, auto_offduty_minutes, task_minutes, daily_call_cap, saver_at_pct, custom_rules FROM org_rules WHERE is_active")).rows[0];
  // 이번에 고른 규칙 → 없으면 전에 쓰던 규칙 → 기본값
  const R: Rules = { ...DEFAULT_RULES, ...(prev ?? {}), ...(rules ?? {}) };
  const org = { ...plan, rounds: R.max_round_trips, budget: R.session_token_budget };
  await db.query("UPDATE org_rules SET is_active = false WHERE is_active");
  await db.query(
    `INSERT INTO org_rules (tenant_id, version, rules_md, max_round_trips, session_token_budget, mission, self_approve, escalate)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [tenantId, v.rows[0].v, rulesMd(org), R.max_round_trips, R.session_token_budget, org.mission, org.self_approve, org.escalate_to_human]);
  await db.query(`UPDATE org_rules SET approval_kinds = $1, auto_offduty_minutes = $2, daily_call_cap = $3, custom_rules = $4, daily_credit_cap = $5, saver_at_pct = $6, task_minutes = $7 WHERE is_active`,
    [R.approval_kinds, R.auto_offduty_minutes, R.daily_call_cap, R.custom_rules, prev?.daily_credit_cap ?? null, prev?.saver_at_pct ?? 80, R.task_minutes]);
  await db.query("UPDATE tenants SET name = $1", [org.org_name]);

  // 기존 봇은 모두 정리 후 새로 채용 (팀 다시 만들기 대비)
  await db.query("UPDATE manager_bots SET status = 'retired', activity = 'offline', retired_at = now(), parent_id = NULL WHERE status <> 'retired'");

  const upsert = async (p: { name: string; title: string; mission: string; resp: string[]; tier: string; soul: string; role: string; field: string | null; parent: string | null; avatar: number; desk: number }) =>
    (await db.query<{ id: string }>(
      `INSERT INTO manager_bots (tenant_id, name, title, mission, responsibilities, out_of_scope, model_tier, soul_md,
                                 is_system, role, field, parent_id, avatar, desk, activity, activity_at)
       VALUES ($1,$2,$3,$4,$5,'{}',$6,$7,$8,$9,$10,$11,$12,$13,'arriving', now())
       ON CONFLICT (tenant_id, name) DO UPDATE SET title = EXCLUDED.title, mission = EXCLUDED.mission,
         responsibilities = EXCLUDED.responsibilities, out_of_scope = '{}', model_tier = EXCLUDED.model_tier,
         soul_md = EXCLUDED.soul_md, is_system = EXCLUDED.is_system, role = EXCLUDED.role, field = EXCLUDED.field,
         parent_id = EXCLUDED.parent_id, avatar = EXCLUDED.avatar, desk = EXCLUDED.desk,
         status = 'active', retired_at = NULL, activity = 'arriving', activity_at = now(), employment = 'permanent', contract_project = NULL, contract_until = NULL
       RETURNING id`,
      [tenantId, p.name, p.title, p.mission, p.resp, p.tier, p.soul, p.role === "hr", p.role, p.field, p.parent, p.avatar, p.desk])).rows[0].id;

  const atlasId = await upsert({ name: ATLAS.name, title: ATLAS.title, mission: ATLAS.mission, resp: ["AI 사용 비용 관리", "출퇴근 관리", "팀원 채용·내보내기"],
    tier: "light", soul: `# ${ATLAS.name}\n${ATLAS.mission}\n\n${rulesMd(org)}`, role: "hr", field: ATLAS.field, parent: null, avatar: 11, desk: -1 });
  const leadId = await upsert({ name: org.lead.name, title: org.lead.title, mission: org.lead.mission, resp: ["요청 정리", "팀원에게 일 나누기", "결과 보고"],
    tier: org.lead.model_tier, soul: leadSoul(org.lead, org.members, org), role: "lead", field: null, parent: null, avatar: 5, desk: 0 });
  const ids = [atlasId, leadId];
  let desk = 1;
  for (const m of org.members) {
    ids.push(await upsert({ name: m.name, title: tx("{0} 담당", [m.field]), mission: m.role, resp: [m.role], tier: m.model_tier,
      soul: memberSoul(m, org.lead.name, org), role: "member", field: m.field, parent: leadId, avatar: AVATARS[(desk - 1) % AVATARS.length], desk }));
    desk++;
  }
  let i = 0;
  for (const id of ids) await enqueue(db, tenantId, "bot.settle", { botId: id }, 3.5 + i++ * 0.5);
  await db.query(`INSERT INTO activity_log (tenant_id, text) VALUES ($1, $2)`,
    [tenantId, tx("팀이 정해졌어요. {0} 팀장과 팀원 {1}명이 출근해요.", [org.lead.name, org.members.length])]);
  return leadId;
}

/** 팀이 바뀌면(채용·내보내기·프로필 수정) 팀장과 팀원의 SOUL.md를 다시 만든다 */
export async function refreshSouls(db: PoolClient) {
  const t = (await db.query<{ name: string; kind: Kind }>(`SELECT name, kind FROM tenants`)).rows[0];
  const r = (await db.query(`SELECT mission, escalate, max_round_trips, session_token_budget FROM org_rules WHERE is_active`)).rows[0] ?? { mission: "", escalate: [] };
  const org = { org_name: t.name, kind: t.kind, mission: r.mission ?? "", escalate_to_human: r.escalate ?? [], rounds: r.max_round_trips as number | undefined, budget: r.session_token_budget as number | undefined };
  const bots = (await db.query<{ id: string; name: string; title: string; mission: string; model_tier: "reasoning" | "coding" | "light"; role: string; field: string | null; soul_extra: string }>(
    `SELECT id, name, title, mission, model_tier, role, field, soul_extra FROM manager_bots WHERE status = 'active' AND role <> 'hr' ORDER BY desk`)).rows;
  const lead = bots.find((b) => b.role === "lead");
  const members = bots.filter((b) => b.role === "member").map((m) => ({ name: m.name, field: m.field ?? "일반", role: m.mission }));
  if (lead) await db.query(`UPDATE manager_bots SET soul_md = $2 WHERE id = $1`, [lead.id, withExtra(leadSoul({ name: lead.name, title: lead.title, mission: lead.mission, model_tier: lead.model_tier }, members, org), lead.soul_extra)]);
  for (const m of bots.filter((b) => b.role === "member")) {
    await db.query(`UPDATE manager_bots SET soul_md = $2 WHERE id = $1`, [m.id, withExtra(memberSoul({ name: m.name, field: m.field ?? tx("일반"), role: m.mission }, lead?.name ?? tx("팀장"), org), m.soul_extra)]);
  }
}
