import { sandboxEnabled } from "@/lib/sandbox";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle } from "@/lib/http";
import { isMock } from "@/lib/llm";
import { localConn } from "@/lib/ai/local";

// 앱 화면이 1~2초마다 가져가는 '지금 상황' 한 장
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => {
      const q = async (sql: string) => (await db.query(sql)).rows;
      const [tenant] = await q(`SELECT t.id, t.name, t.kind, t.goal, t.office_design, p.display_name AS plan, p.max_manager_bots AS max_members
                                  FROM tenants t JOIN plans p ON p.code = t.plan_code`);
      const [wallet] = await q(`SELECT balance_credits::int AS balance FROM credit_wallets`);
      const bots = await q(`SELECT id, name, title, mission, model_tier, is_system, role, field, parent_id, avatar, desk, activity, activity_label,
                                   activity_target, employment, contract_project, contract_until::text, status
                              FROM manager_bots WHERE status = 'active' OR activity <> 'offline' ORDER BY is_system DESC, role = 'lead' DESC, desk`);
      const sessions = await q(`SELECT id, task_id, manager_bot_id, label, purpose, status, model, tokens_used, token_budget
                                  FROM worker_sessions WHERE status = 'running' ORDER BY created_at`);
      const tasks = await q(`SELECT t.id, t.title, t.status, t.round_trips, t.updated_at, t.created_at, b.name AS owner, b.id AS owner_id, b.field AS owner_field,
                                    p.name AS project, t.dispatched, t.depends_on, t.source, t.approval_kind, t.review_note, t.group_id, t.stage,
                                    t.due_at, t.start_at, t.resume_at, t.pages, t.plan_state, t.plan,
                                    CASE WHEN t.pages > 0 THEN (SELECT json_build_object('done', count(*) FILTER (WHERE s.status IN ('written','ok')), 'ok', count(*) FILTER (WHERE s.status = 'ok'), 'total', count(*)) FROM doc_sections s WHERE s.task_id = t.id) END AS sections,
                                    EXISTS (SELECT 1 FROM tasks a WHERE a.id = ANY(t.after_ids) AND a.status <> 'done') AS waiting,
                                    d.title AS depends_title, d.status AS depends_status, r.name AS reviewer,
                                    (SELECT id FROM deliverables x WHERE x.task_id = t.id ORDER BY version DESC LIMIT 1) AS deliverable_id,
                                    (SELECT purpose FROM worker_sessions w WHERE w.task_id = t.id AND w.status = 'running' LIMIT 1) AS running,
                                    (SELECT count(*)::int FROM handoffs h WHERE h.task_id = t.id) AS handoffs,
                                    (SELECT json_build_object('exit_code', x.exit_code, 'timed_out', x.timed_out, 'error', x.error, 'ms', x.duration_ms)
                                       FROM sandbox_runs x WHERE x.task_id = t.id ORDER BY x.created_at DESC LIMIT 1) AS run
                               FROM tasks t JOIN manager_bots b ON b.id = t.owner_bot_id JOIN projects p ON p.id = t.project_id
                               LEFT JOIN tasks d ON d.id = t.depends_on LEFT JOIN manager_bots r ON r.id = t.reviewer_bot_id
                              ORDER BY t.updated_at DESC LIMIT 100`);
      const [meeting] = await q(`SELECT id, topic, status FROM meetings WHERE status IN ('running','paused','summarizing') ORDER BY created_at DESC LIMIT 1`);
      const [stats] = await q(`SELECT (SELECT count(*) FROM tasks WHERE source <> 'meeting')::int AS tasks,
                                      (SELECT count(*) FROM approval_requests WHERE status <> 'pending')::int AS decided,
                                      (SELECT count(*) FROM meetings WHERE status = 'done')::int AS meetings,
                                      (SELECT count(*) FROM routines)::int AS routines,
                                      (SELECT (owner_profile ? 'name') FROM tenants) AS profile,
                                      (SELECT count(*) FROM ai_connections WHERE enabled)::int AS ai`);
      if (stats && (await localConn())) stats.ai += 1;
      const approvals = await q(`SELECT a.id, a.kind, a.summary, a.payload, a.created_at, a.task_id, b.name AS requester, b.id AS requester_id
                                   FROM approval_requests a JOIN manager_bots b ON b.id = a.requested_by
                                  WHERE a.status = 'pending' ORDER BY a.created_at`);
      const feed = await q(`SELECT id, text, created_at FROM activity_log ORDER BY id DESC LIMIT 20`);
      const [hr] = await q(`SELECT r.daily_call_cap AS cap, u.calls FROM org_rules r CROSS JOIN usage_today u WHERE r.is_active`);
      const lead = bots.find((b) => b.role === "lead" && b.status === "active")?.id ?? null;
      return { tenant, wallet, lead, bots, sessions, tasks, approvals, feed, hr: hr ?? { cap: null, calls: 0 }, meeting: meeting ?? null, stats, sandbox: sandboxEnabled(),
        mock: (await isMock(db)), now: new Date().toISOString() };
    });
  });
}
