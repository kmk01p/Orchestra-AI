import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { startTask } from "@/lib/engine/handlers";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

// [▶ 시작]: '준비됨' 카드를 팀원에게 보낸다 (앞 작업이 안 끝났으면 끝나는 즉시 자동 시작)
export async function POST(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "카드를 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const t = (await db.query(`SELECT status, dispatched FROM tasks WHERE id = $1`, [id])).rows[0];
      if (!t) throw new HttpError(404, "카드를 찾을 수 없어요.");
      if (t.status !== "queued" || t.dispatched) throw new HttpError(409, "이미 시작한 카드예요.");
      return { state: await startTask(db, s.tenantId, id) };
    });
  });
}

// '준비됨' 카드 지우기 (시작 전만)
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => {
      const { rowCount } = await db.query(`DELETE FROM tasks WHERE id = $1 AND status = 'queued' AND NOT dispatched`, [id]);
      if (!rowCount) throw new HttpError(409, "시작 전 카드만 지울 수 있어요.");
      return { ok: true };
    });
  });
}
