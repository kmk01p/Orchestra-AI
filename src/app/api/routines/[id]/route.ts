import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ enabled: z.boolean() });

// 켜기·끄기 (다시 켤 때 꺼 둔 동안 지난 예약이 한꺼번에 실행되지 않게 지금부터 센다)
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => { await db.query(`UPDATE routines SET enabled = $2, last_run_at = CASE WHEN $2 AND NOT enabled THEN now() ELSE last_run_at END WHERE id = $1`, [id, b.enabled]); return { ok: true }; });
  });
}

export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM routines WHERE id = $1`, [id]); return { ok: true }; });
  });
}
