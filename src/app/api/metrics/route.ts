import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({ name: z.string().trim().min(1).max(60), unit: z.string().trim().max(12).default(""), better: z.enum(["up", "down"]).default("up"), every: z.enum(["week", "month"]).default("week") });
// 볼 숫자를 직접 더하기
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant(), b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if ((await db.query(`SELECT 1 FROM metrics`)).rowCount! >= 20) throw new HttpError(400, "숫자는 20개까지 볼 수 있어요.");
      const r = await db.query(`INSERT INTO metrics (tenant_id, seq, name, unit, better, every) SELECT $1, COALESCE(max(seq), 0) + 1, $2, $3, $4, $5 FROM metrics ON CONFLICT DO NOTHING RETURNING id`, [s.tenantId, b.name, b.unit, b.better, b.every]);
      if (!r.rowCount) throw new HttpError(409, "이미 있는 항목이에요.");
      return { ok: true };
    });
  });
}
