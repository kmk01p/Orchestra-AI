import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "회의를 찾을 수 없어요.");
    return withTenant(s.tenantId, async (db) => {
      const m = (await db.query(
        `SELECT m.*, (SELECT json_agg(json_build_object('id', b.id, 'name', b.name, 'title', b.title, 'avatar', b.avatar)) FROM manager_bots b WHERE b.id = ANY(m.bot_ids)) AS bots,
                (SELECT d.id FROM deliverables d WHERE d.task_id = m.task_id LIMIT 1) AS doc_id
           FROM meetings m WHERE m.id = $1`, [id])).rows[0];
      if (!m) throw new HttpError(404, "회의를 찾을 수 없어요.");
      return m;
    });
  });
}

const Body = z.object({ action: z.enum(["pause", "resume", "finish", "say", "cancel"]), text: z.string().trim().min(1).max(300).optional() });

// 회의 조종: 일시정지 · 다시 시작 · 지금 마무리 · 끼어들기(대표 발언) · 취소
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      const m = (await db.query<{ status: string; bot_ids: string[]; rounds: number }>(`SELECT status, bot_ids, rounds FROM meetings WHERE id = $1`, [id])).rows[0];
      if (!m) throw new HttpError(404, "회의를 찾을 수 없어요.");
      if (!["running", "paused"].includes(m.status)) throw new HttpError(409, "이미 끝난 회의예요.");
      if (b.action === "pause") await db.query(`UPDATE meetings SET status = 'paused' WHERE id = $1`, [id]);
      if (b.action === "resume" || b.action === "finish" || b.action === "say") {
        if (b.action === "say") {
          if (!b.text) throw new HttpError(400, "할 말을 적어 주세요.");
          await db.query(`UPDATE meetings SET transcript = transcript || $2::jsonb WHERE id = $1`,
            [id, JSON.stringify([{ who: "user", name: "대표", text: b.text, at: new Date().toISOString() }])]);
        }
        if (b.action === "finish") await db.query(`UPDATE meetings SET turn = $2 WHERE id = $1`, [id, m.bot_ids.length * m.rounds]);
        if (m.status === "paused" || b.action === "finish") {
          await db.query(`UPDATE meetings SET status = 'running' WHERE id = $1`, [id]);
          await enqueue(db, s.tenantId, "meeting.run", { meetingId: id }, 0);
        }
      }
      if (b.action === "cancel") {
        await db.query(`UPDATE meetings SET status = 'cancelled' WHERE id = $1`, [id]);
        await db.query(`UPDATE manager_bots SET activity = 'idle', activity_label = NULL WHERE id = ANY($1) AND activity = 'meeting'`, [m.bot_ids]);
      }
      return { ok: true };
    });
  });
}
