import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { handle, HttpError } from "@/lib/http";

// 요약하기: 엔진에 맡기고 바로 돌아온다 (큰 파일은 몇 분 걸릴 수 있어서). 화면은 미리보기를 다시 불러 확인한다
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "파일을 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const f = (await db.query<{ chars: number; summary_state: string | null }>(`SELECT length(text)::int AS chars, summary_state FROM tenant_files WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!f) throw new HttpError(404, "파일을 찾을 수 없어요.");
      if (!f.chars) throw new HttpError(400, "글자를 읽지 못한 파일이라 요약할 수 없어요.");
      if (f.summary_state !== "running") {
        await db.query(`UPDATE tenant_files SET summary_state = 'running' WHERE id = $1`, [id]);
        await enqueue(db, s.tenantId, "file.summary", { fileId: id }, 0);
      }
      return { ok: true };
    });
  });
}
