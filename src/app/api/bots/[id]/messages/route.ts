import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import type { Extra } from "@/lib/guide-text";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "대화방을 찾을 수 없어요.");
    const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
    return withTenant(s.tenantId, async (db) => {
      const { rows } = await db.query(
        `SELECT id::int, author, content, task_id, file_ids, extra, created_at FROM bot_messages WHERE bot_id = $1 AND id > $2 ORDER BY id LIMIT 300`, [id, after]);
      return { messages: rows };
    });
  });
}

const Body = z.object({ text: z.string().trim().min(1).max(20000), file_ids: z.array(z.uuid()).max(30).default([]),
  /** 팀장이 되물은 질문 카드에 답한 것이면 그 메시지 번호 */ ask_id: z.number().int().positive().optional() });

// 대표 → 팀장: 대표는 팀장하고만 이야기한다. 팀장이 판단해서 팀원에게 나눠 준다.
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "대화방을 찾을 수 없어요.");
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT id, role FROM manager_bots WHERE id = $1 AND status = 'active'`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "대화방을 찾을 수 없어요.");
      if (bot.role !== "lead") throw new HttpError(400, "일은 팀장에게 말씀해 주세요. 팀장이 알맞은 팀원에게 나눠 줘요.");
      // 고른 파일은 이 회사 것만 (RLS가 남의 파일을 숨긴다)
      const fileIds = b.file_ids.length ? (await db.query<{ id: string }>(`SELECT id FROM tenant_files WHERE id = ANY($1::uuid[])`, [b.file_ids])).rows.map((r) => r.id) : [];
      // 되물은 질문의 답이면 처음 부탁과 이어 준다. 카드 대신 말로 답해도(바로 앞이 질문이면) 같다
      const ask = (await db.query<{ id: string; extra: Extra | null }>(
        b.ask_id ? `SELECT id, extra FROM bot_messages WHERE bot_id = $1 AND id = $2` : `SELECT id, extra FROM bot_messages WHERE bot_id = $1 AND author <> 'system' ORDER BY id DESC LIMIT 1`, b.ask_id ? [id, b.ask_id] : [id])).rows[0];
      const asked = ask?.extra?.type === "ask" ? ask.extra : null;
      if (b.ask_id && !asked) throw new HttpError(404, "질문을 찾을 수 없어요.");
      if (b.ask_id && (await db.query(`SELECT 1 FROM bot_messages WHERE bot_id = $1 AND id > $2 AND author = 'user' LIMIT 1`, [id, b.ask_id])).rowCount) throw new HttpError(409, "이미 답한 질문이에요.");
      await db.query(`INSERT INTO bot_messages (tenant_id, bot_id, author, content, file_ids) VALUES ($1,$2,'user',$3,$4)`, [s.tenantId, id, b.text, fileIds]);
      await enqueue(db, s.tenantId, "manager.handle", { botId: id, text: b.text, fileIds: [...new Set([...(asked?.fileIds ?? []), ...fileIds])], ...(asked ? { ask: { request: asked.request }, form: !!b.ask_id } : {}) }, 0);
      return { ok: true };
    });
  });
}
