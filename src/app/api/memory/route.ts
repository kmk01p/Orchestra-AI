import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenantSteps } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { hasVector, recall, remember } from "@/lib/memory";

// 회사 기억 목록 (검색어가 있으면 관련 높은 순, 없으면 최근 순)
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
    return withTenantSteps(s.tenantId, async (db) => {
      const vector = await hasVector(db);
      const embedded = vector ? Number((await db.query(`SELECT count(*)::int AS n FROM tenant_memories WHERE embedding IS NOT NULL`)).rows[0].n) : 0;
      const total = Number((await db.query(`SELECT count(*)::int AS n FROM tenant_memories`)).rows[0].n);
      if (q) {
        const r = await recall(db, q, { k: 20 });
        return { mode: r.mode, vector, embedded, total, memories: r.memories };
      }
      const memories = (await db.query(
        `SELECT id, content, kind, source, pinned, scope, uses, created_at FROM tenant_memories ORDER BY pinned DESC, created_at DESC LIMIT 200`)).rows;
      return { mode: "list", vector, embedded, total, memories };
    });
  });
}

const Add = z.object({
  content: z.string().trim().min(2).max(1000),
  kind: z.enum(["preference", "fact", "decision", "note"]).default("fact"),
  pinned: z.boolean().default(false),
});
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Add);
    try {
      return await withTenantSteps(s.tenantId, async (db) => ({ id: await remember(db, s.tenantId, { content: b.content, kind: b.kind, pinned: b.pinned, source: "user" }) }));
    } catch (e) {
      if (/MEMORY_LIMIT/.test(String((e as Error).message))) throw new HttpError(409, "고정 기억은 20개까지예요. 다른 것을 먼저 풀어 주세요.");
      throw e;
    }
  });
}
