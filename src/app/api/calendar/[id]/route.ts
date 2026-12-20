import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "일정을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM calendar_events WHERE id = $1`, [id]); return { ok: true }; });
  });
}
