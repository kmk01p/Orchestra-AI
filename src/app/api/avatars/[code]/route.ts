import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";

type P = { params: Promise<{ code: string }> };

// 팀원 사진 보기 (같은 회사 사람만: RLS)
export async function GET(_: Request, { params }: P) {
  const { code } = await params;
  const n = Number(code);
  if (!Number.isInteger(n) || n <= 0) return new Response(null, { status: 404 });
  let s;
  try { s = await requireTenant(); } catch { return new Response(null, { status: 401 }); }
  const row = await withTenant(s.tenantId, async (db) =>
    (await db.query<{ mime: string; data: Buffer }>(`SELECT mime, data FROM bot_photos WHERE id = $1`, [n])).rows[0]);
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { "content-type": row.mime, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" },
  });
}
