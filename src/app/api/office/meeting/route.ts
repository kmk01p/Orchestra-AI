import { tx } from "@/lib/i18n";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { wakeIfAway } from "@/lib/engine/hr";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({
  botIds: z.array(z.uuid()).min(2).max(4),
  topic: z.string().trim().min(2).max(200),
  goal: z.string().trim().max(300).optional().default(""),
  rounds: z.number().int().min(1).max(3).optional().default(2),
  criticId: z.uuid().nullable().optional(),
});

// 회의 열기: 참가자 2~4명, 한 사람당 1~3번 발언(비용 상한), 비판 역할 1명(선택)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (b.criticId && !b.botIds.includes(b.criticId)) throw new HttpError(400, "비판 역할은 참가자 중에서 골라 주세요.");
    return withTenant(s.tenantId, async (db) => {
      const busy = (await db.query(`SELECT 1 FROM meetings WHERE status IN ('running','paused','summarizing')`)).rows[0];
      if (busy) throw new HttpError(409, "이미 진행 중인 회의가 있어요. 먼저 마무리해 주세요.");
      const { rows } = await db.query<{ id: string; name: string; activity: string }>(
        `SELECT id, name, activity FROM manager_bots WHERE id = ANY($1) AND status = 'active' AND role <> 'hr'`, [b.botIds]);
      if (rows.length !== b.botIds.length) throw new HttpError(404, "참가자를 찾을 수 없어요.");
      const busyOne = rows.find((r) => !["idle", "offline", "leaving", "arriving"].includes(r.activity));
      if (busyOne) throw new HttpError(409, tx("{0} 님이 지금 다른 일을 하고 있어요. 끝나면 다시 모아 주세요.", [busyOne.name]));
      for (const r of rows) await wakeIfAway(db, s.tenantId, r); // 퇴근한 사람은 인사팀이 불러온다
      const m = (await db.query<{ id: string }>(
        `INSERT INTO meetings (tenant_id, topic, goal, bot_ids, critic_id, rounds) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [s.tenantId, b.topic, b.goal, b.botIds, b.criticId ?? null, b.rounds])).rows[0];
      await enqueue(db, s.tenantId, "meeting.run", { meetingId: m.id }, 1);
      return { id: m.id };
    });
  });
}
