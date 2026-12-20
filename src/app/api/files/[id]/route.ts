import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

// 원본 내려받기
export async function GET(_req: Request, { params }: P) {
  const { id } = await params;
  try {
    const s = await requireTenant();
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "파일을 찾을 수 없어요.");
    const f = await withTenant(s.tenantId, async (db) =>
      (await db.query<{ name: string; mime: string; data: Buffer }>(`SELECT name, mime, data FROM tenant_files WHERE id = $1`, [id])).rows[0]);
    if (!f) throw new HttpError(404, "파일을 찾을 수 없어요.");
    return new Response(new Uint8Array(f.data), {
      headers: {
        // 브라우저가 열지 않고 내려받게 (올린 파일 속 스크립트가 이 사이트에서 실행되지 않도록)
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    return handle(async () => { throw e; });
  }
}

// 지우기
export async function DELETE(_req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "파일을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const r = await db.query(`DELETE FROM tenant_files WHERE id = $1`, [id]);
      if (!r.rowCount) throw new HttpError(404, "파일을 찾을 수 없어요.");
      return { ok: true };
    });
  });
}
