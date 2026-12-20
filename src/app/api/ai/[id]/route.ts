import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ enabled: z.boolean().optional(), first: z.boolean().optional() });

// 켜기/끄기, [먼저 쓰기]
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.enabled !== undefined) await db.query(`UPDATE ai_connections SET enabled = $2 WHERE id = $1`, [id, b.enabled]);
      if (b.first) await db.query(`UPDATE ai_connections SET priority = (SELECT COALESCE(min(priority), 0) - 1 FROM ai_connections) WHERE id = $1`, [id]);
      return { ok: true };
    });
  });
}

// 연결 끊기 (잠가 둔 키도 함께 지움)
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM ai_connections WHERE id = $1`, [id]); return { ok: true }; });
  });
}
