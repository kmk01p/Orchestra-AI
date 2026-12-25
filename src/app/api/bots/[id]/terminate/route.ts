import { tx } from "@/lib/i18n";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { log } from "@/lib/engine/office";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

// 팀원 내보내기는 되돌릴 수 없는 결정 → 인사팀이 결재를 올리고, 대표가 승인해야 실행
export async function POST(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT id, name, role FROM manager_bots WHERE id = $1 AND status = 'active'`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "팀원을 찾을 수 없어요.");
      if (bot.role !== "member") throw new HttpError(400, "팀원만 내보낼 수 있어요. 팀장을 바꾸려면 '팀 다시 만들기'를 써 주세요.");
      const left = (await db.query(`SELECT count(*)::int AS n FROM manager_bots WHERE role = 'member' AND status = 'active'`)).rows[0].n;
      if (left <= 2) throw new HttpError(409, "팀원은 최소 2명이 있어야 해요. 만든 사람과 확인하는 사람이 달라야 하거든요.");
      const dup = (await db.query(`SELECT 1 FROM approval_requests WHERE status = 'pending' AND kind = 'bot_termination' AND payload->>'botId' = $1`, [id])).rows[0];
      if (dup) throw new HttpError(409, "이미 결재함에 올라가 있어요.");
      const atlas = (await db.query(`SELECT id FROM manager_bots WHERE is_system AND status = 'active' LIMIT 1`)).rows[0];
      if (!atlas) throw new HttpError(409, "인사 담당 아틀라스가 없어요.");
      await db.query(`INSERT INTO approval_requests (tenant_id, requested_by, kind, summary, payload) VALUES ($1,$2,'bot_termination',$3,$4)`,
        [s.tenantId, atlas.id, tx("{0} 내보내기", [bot.name]), { botId: id }]);
      await db.query(`UPDATE manager_bots SET activity = 'awaiting_approval', activity_label = $2, activity_at = now() WHERE id = $1`,
        [atlas.id, tx("{0} 내보내기 결재 요청", [bot.name])]);
      await log(db, s.tenantId, atlas.id, tx("인사팀: {0} 내보내기 결재 요청", [bot.name]));
      return { ok: true };
    });
  });
}
