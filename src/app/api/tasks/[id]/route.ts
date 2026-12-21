import { tx } from "@/lib/i18n";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { startTask } from "@/lib/engine/handlers";
import { log, tell } from "@/lib/engine/office";
import { acceptPlan, cancelAndTell, groupOf, planText, replan, retryTasks, runNow, setDue } from "@/lib/engine/plan";
import { body, handle, HttpError } from "@/lib/http";
import { when } from "@/lib/schedule";

type P = { params: Promise<{ id: string }> };
const idOf = async (params: P["params"]) => {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "작업을 찾을 수 없어요.");
  return id;
};

// 일정·작업 자세히 보기: 같은 묶음의 단계, 담당자, 진행 기록, 결과물
export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    return withTenant(s.tenantId, async (db) => {
      const g = await groupOf(db, id);
      if (!g.length) throw new HttpError(404, "작업을 찾을 수 없어요.");
      const ids = g.map((t) => t.id);
      const steps = (await db.query(
        `SELECT t.id, t.title, t.status, t.stage, t.pages, t.dispatched, t.round_trips, t.review_note, t.approval_kind, t.start_at, t.resume_at, t.plan_state, t.created_at, t.updated_at,
                b.name AS owner, b.id AS owner_id, b.field AS owner_field, b.avatar AS owner_avatar, r.name AS reviewer, p.name AS project, t.brief,
                (SELECT id FROM deliverables x WHERE x.task_id = t.id ORDER BY version DESC LIMIT 1) AS deliverable_id,
                (SELECT length(content) FROM deliverables x WHERE x.task_id = t.id ORDER BY version DESC LIMIT 1) AS chars,
                CASE WHEN t.pages > 0 THEN (SELECT json_build_object('done', count(*) FILTER (WHERE s.status IN ('written','ok')), 'ok', count(*) FILTER (WHERE s.status = 'ok'), 'total', count(*)) FROM doc_sections s WHERE s.task_id = t.id) END AS sections
           FROM tasks t JOIN manager_bots b ON b.id = t.owner_bot_id JOIN projects p ON p.id = t.project_id LEFT JOIN manager_bots r ON r.id = t.reviewer_bot_id
          WHERE t.id = ANY($1::uuid[]) ORDER BY t.stage, t.created_at`, [ids])).rows;
      const history = (await db.query(
        `SELECT * FROM (
           SELECT e.created_at AS at, b.name AS who, t.title AS task, 'status' AS type, e.to_status AS text FROM task_events e JOIN tasks t ON t.id = e.task_id LEFT JOIN manager_bots b ON b.id = e.owner_bot_id WHERE e.task_id = ANY($1::uuid[])
           UNION ALL
           SELECT v.created_at, b.name, t.title, v.type, COALESCE(v.content->>'text', v.content->>'summary', '') FROM session_events v JOIN worker_sessions w ON w.id = v.worker_session_id JOIN tasks t ON t.id = w.task_id JOIN manager_bots b ON b.id = w.manager_bot_id WHERE w.task_id = ANY($1::uuid[])
         ) h ORDER BY at DESC LIMIT 60`, [ids])).rows;
      const chapters = (await db.query(
        `SELECT s.chapter, min(s.idx) AS idx, (t.doc->'chapters'->s.chapter->>'title') AS title, count(*)::int AS total, count(*) FILTER (WHERE s.status IN ('written','ok'))::int AS done
           FROM doc_sections s JOIN tasks t ON t.id = s.task_id WHERE s.task_id = ANY($1::uuid[]) GROUP BY s.task_id, s.chapter, t.doc ORDER BY 1`, [ids])).rows;
      return { id: g[0].id, title: g[0].title, due_at: g[0].due_at, plan: g.find((t) => t.plan)?.plan ?? null, plan_state: g[0].plan_state, steps, history, chapters };
    });
  });
}

// [▶ 시작]: '준비됨' 카드를 팀원에게 보낸다 (앞 작업이 안 끝났으면 끝나는 즉시 자동 시작)
export async function POST(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    return withTenant(s.tenantId, async (db) => {
      const t = (await db.query(`SELECT status, dispatched FROM tasks WHERE id = $1`, [id])).rows[0];
      if (!t) throw new HttpError(404, "카드를 찾을 수 없어요.");
      if (t.status !== "queued" || t.dispatched) throw new HttpError(409, "이미 시작한 카드예요.");
      return { state: await startTask(db, s.tenantId, id) };
    });
  });
}

const Patch = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), all: z.boolean().default(false) }),       // 취소 (all = 같이 맡긴 단계 모두)
  z.object({ action: z.literal("retry") }),                                          // 멈췄거나 취소한 일 다시 하기
  z.object({ action: z.literal("now") }),                                            // 예약·쉬는 중인 일을 지금 바로
  z.object({ action: z.literal("accept") }),                                         // 제시한 기한대로 시작
  z.object({ action: z.literal("due"), due_at: z.iso.datetime({ offset: true }).nullable() }), // 기한 바꾸기
]);
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    const b = await body(req, Patch);
    return withTenant(s.tenantId, async (db) => {
      const g = await groupOf(db, id);
      if (!g.length) throw new HttpError(404, "작업을 찾을 수 없어요.");
      if (b.action === "cancel") {
        const n = await cancelAndTell(db, s.tenantId, id, b.all);
        if (!n) throw new HttpError(409, "이미 끝났거나 취소한 작업이에요.");
        return { ok: true, cancelled: n };
      }
      if (b.action === "retry") {
        const n = await retryTasks(db, s.tenantId, id);
        if (!n) throw new HttpError(409, "다시 할 작업이 없어요.");
        await tell(db, s.tenantId, tx("\"{0}\" 다시 할게요. 해 둔 데까지는 이어서 해요.", [g[0].title]), g[0].id);
        return { ok: true, restarted: n };
      }
      if (b.action === "now") return { ok: true, started: await runNow(db, s.tenantId, id) };
      if (b.action === "accept") {
        if (!(await acceptPlan(db, s.tenantId, id))) throw new HttpError(409, "이미 시작한 작업이에요.");
        return { ok: true };
      }
      if (b.due_at && new Date(b.due_at).getTime() < Date.now()) throw new HttpError(400, "지난 시각으로는 바꿀 수 없어요.");
      // 아직 시작 전 제안이면 새 기한으로 다시 계산해서 알려 준다
      if (g[0].plan_state === "proposed" && b.due_at) {
        const p = await replan(db, s.tenantId, id, { due: b.due_at });
        if (p) { await tell(db, s.tenantId, planText(p), g[0].id); return { ok: true, plan: p }; }
      }
      await setDue(db, s.tenantId, id, b.due_at);
      await log(db, s.tenantId, null, b.due_at ? tx("\"{0}\" 기한 변경: {1}", [g[0].title, when(b.due_at)]) : tx("\"{0}\" 기한을 없앴어요", [g[0].title]));
      return { ok: true };
    });
  });
}

// '준비됨' 카드 지우기 (시작 전만)
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    return withTenant(s.tenantId, async (db) => {
      const { rowCount } = await db.query(`DELETE FROM tasks WHERE id = $1 AND status = 'queued' AND NOT dispatched`, [id]);
      if (!rowCount) throw new HttpError(409, "시작 전 카드만 지울 수 있어요.");
      return { ok: true };
    });
  });
}
