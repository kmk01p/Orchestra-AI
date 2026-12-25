import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({ title: z.string().trim().min(1).max(160), stage: z.string().trim().max(60).default("") });
// 챙길 것을 직접 더하기
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant(), b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      const r = await db.query(`INSERT INTO checks (tenant_id, seq, title, stage) SELECT $1, COALESCE(max(seq), 0) + 1, $2, $3 FROM checks ON CONFLICT DO NOTHING RETURNING id`, [s.tenantId, b.title, b.stage]);
      if (!r.rowCount) throw new HttpError(409, "이미 있는 항목이에요.");
      return { ok: true };
    });
  });
}
