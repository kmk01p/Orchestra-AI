import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { getLead } from "@/lib/engine/office";
import { addStep, roadmap, startStep } from "@/lib/guide";
import { body, handle, HttpError } from "@/lib/http";
import { metricStep } from "@/lib/road";

type P = { params: Promise<{ id: string }> };
const good = (id: string) => { if (!z.uuid().safeParse(id).success) throw new HttpError(404, "숫자를 찾을 수 없어요."); };
const num = z.number().finite().min(-1e13).max(1e13);
const Body = z.object({ target: num.nullable().optional(), due: z.iso.date().nullable().optional(), value: num.optional(), at: z.iso.date().optional() });

// 목표 정하기(target, due) · 오늘 숫자 적기(value). 같은 날은 새로 쓴다
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params, b = await body(req, Body);
    good(id);
    return withTenant(s.tenantId, async (db) => {
      if (!(await db.query(`SELECT 1 FROM metrics WHERE id = $1`, [id])).rowCount) throw new HttpError(404, "숫자를 찾을 수 없어요.");
      if (b.target !== undefined) await db.query(`UPDATE metrics SET target = $2 WHERE id = $1`, [id, b.target]);
      if (b.due !== undefined) await db.query(`UPDATE metrics SET due = $2 WHERE id = $1`, [id, b.due]);
      if (b.value !== undefined) await db.query(`INSERT INTO metric_entries (tenant_id, metric_id, at, value) VALUES ($1,$2,COALESCE($3::date, now()::date),$4) ON CONFLICT (metric_id, at) DO UPDATE SET value = EXCLUDED.value`, [s.tenantId, id, b.at ?? null, b.value]);
      return { ok: true };
    });
  });
}
// 목표를 따라잡을 방법을 팀에게 맡기기
export async function POST(_req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params;
    good(id);
    return withTenant(s.tenantId, async (db) => {
      const r = await roadmap(db), m = r.metrics.find((x) => x.id === id), lead = await getLead(db);
      if (!m) throw new HttpError(404, "숫자를 찾을 수 없어요.");
      if (!lead) throw new HttpError(404, "팀장이 없어요.");
      const step = metricStep(m), old = r.items.find((x) => x.title === step.title && x.state !== "done");
      if (old?.state === "doing") throw new HttpError(409, "이미 하고 있는 일이에요.");
      await startStep(db, s.tenantId, lead.id, { id: old?.id ?? (await addStep(db, s.tenantId, { ...step, phase: r.stages.find((x) => x.now)?.name ?? "" })), request: step.request });
      await db.query(`UPDATE metrics SET told_at = now() WHERE id = $1`, [id]);
      return { ok: true };
    });
  });
}
export async function DELETE(_req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params;
    good(id);
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM metrics WHERE id = $1`, [id]); return { ok: true }; });
  });
}
