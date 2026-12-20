import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { hasVector } from "@/lib/memory";

type P = { params: Promise<{ id: string }> };
const idOf = async (params: P["params"]) => {
  const { id } = await params;
  if (!/^\d{1,18}$/.test(id)) throw new HttpError(404, "기억을 찾을 수 없어요.");
  return id;
};

const Patch = z.object({ pinned: z.boolean().optional(), content: z.string().trim().min(2).max(1000).optional() });
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    const b = await body(req, Patch);
    try {
      return await withTenant(s.tenantId, async (db) => {
        const resetVec = b.content && (await hasVector(db)) ? ", embedding = NULL" : "";
        const r = await db.query(`UPDATE tenant_memories SET pinned = COALESCE($2, pinned), content = COALESCE($3, content)${resetVec} WHERE id = $1`,
          [id, b.pinned ?? null, b.content ?? null]);
        if (!r.rowCount) throw new HttpError(404, "기억을 찾을 수 없어요.");
        return { ok: true };
      });
    } catch (e) {
      if (/MEMORY_LIMIT/.test(String((e as Error).message))) throw new HttpError(409, "고정 기억은 20개까지예요. 다른 것을 먼저 풀어 주세요.");
      throw e;
    }
  });
}

export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const id = await idOf(params);
    return withTenant(s.tenantId, async (db) => {
      const r = await db.query(`DELETE FROM tenant_memories WHERE id = $1`, [id]);
      if (!r.rowCount) throw new HttpError(404, "기억을 찾을 수 없어요.");
      return { ok: true };
    });
  });
}
