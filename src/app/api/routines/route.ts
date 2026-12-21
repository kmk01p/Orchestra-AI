import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";

export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({
      routines: (await db.query(
        `SELECT r.id, r.bot_id, b.name AS bot, r.text, to_char(r.at_time, 'HH24:MI') AS at_time, r.days, r.month_day, r.enabled, r.last_run_at
           FROM routines r JOIN manager_bots b ON b.id = r.bot_id WHERE b.status = 'active' ORDER BY r.at_time`)).rows,
    }));
  });
}

const Body = z.object({
  botId: z.uuid(), text: z.string().trim().min(2).max(2000),
  at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), days: z.array(z.number().int().min(0).max(6)).min(1).max(7), monthDay: z.number().int().min(1).max(31).nullable().optional(),
});

// 반복 업무 만들기 (예: 평일 오전 9시 "오늘 할 일 브리핑해줘")
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      const n = (await db.query(`SELECT count(*)::int n FROM routines`)).rows[0].n;
      if (n >= 20) throw new HttpError(409, "반복 업무는 20개까지 만들 수 있어요.");
      const bot = (await db.query(`SELECT 1 FROM manager_bots WHERE id = $1 AND status = 'active' AND role = 'lead'`, [b.botId])).rows[0];
      if (!bot) throw new HttpError(404, "담당 팀장을 찾을 수 없어요.");
      // last_run_at = 지금: 이미 지난 예약 시각은 건너뛰고 다음에 돌아오는 때부터 (만들자마자 갑자기 실행되지 않게)
      const r = (await db.query<{ id: string }>(
        `INSERT INTO routines (tenant_id, bot_id, text, at_time, days, month_day, last_run_at)
         VALUES ($1,$2,$3,$4,$5,$6,now()) RETURNING id`,
        [s.tenantId, b.botId, b.text, b.at, b.days, b.monthDay ?? null])).rows[0];
      return { id: r.id };
    });
  });
}
