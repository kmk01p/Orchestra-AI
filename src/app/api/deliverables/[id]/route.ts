import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => {
      const d = (await db.query(`SELECT id, title, content, version, created_at FROM deliverables WHERE id = $1`, [id])).rows[0];
      if (!d) throw new HttpError(404, "산출물을 찾을 수 없어요.");
      return d;
    });
  });
}
