import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({ starred: z.boolean() });

// 별표: 자주 볼 결과물을 위에 모아 둔다 (id = 작업 번호)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "결과물을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      if (!(await db.query(`UPDATE tasks SET starred = $2 WHERE id = $1`, [id, b.starred])).rowCount) throw new HttpError(404, "결과물을 찾을 수 없어요.");
      return { ok: true };
    });
  });
}
