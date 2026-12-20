import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

// [지금 해 보기]: 예약 시간을 기다리지 않고 한 번 실행
export async function POST(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => {
      const r = (await db.query(`SELECT id, bot_id, text FROM routines WHERE id = $1`, [id])).rows[0];
      if (!r) throw new HttpError(404, "반복 업무를 찾을 수 없어요.");
      await enqueue(db, s.tenantId, "routine.run", { routineId: r.id, botId: r.bot_id, text: r.text }, 0);
      return { ok: true };
    });
  });
}
