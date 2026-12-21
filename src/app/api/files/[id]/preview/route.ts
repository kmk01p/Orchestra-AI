import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

const PREVIEW = 40_000;
// 미리보기: 뽑아 둔 글의 앞부분 + 요약 (원본 파일은 화면에서 실행하지 않는다)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "파일을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const f = (await db.query(
        `SELECT id, name, mime, size, length(text)::int AS chars, note, created_at, summary, summary_state, left(text, ${PREVIEW}) AS text FROM tenant_files WHERE id = $1`, [id])).rows[0];
      if (!f) throw new HttpError(404, "파일을 찾을 수 없어요.");
      return { file: f };
    });
  });
}
