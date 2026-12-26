import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { tx } from "@/lib/i18n";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";
import type { PoolClient } from "pg";
import { knownNames } from "@/lib/integrations";
import { fillBlanks, findBlanks, mailDraft } from "@/lib/mail-text";

type P = { params: Promise<{ id: string }> };
const Body = z.object({
  approve: z.boolean(), note: z.string().trim().max(500).optional(),
  // 외부 발송 결재: 어디로 보낼지 (연결해 둔 곳만)
  send: z.object({ slack: z.boolean().optional(), kakao: z.boolean().optional(), email: z.array(z.email()).max(20).optional(), subject: z.string().trim().max(200).optional(),
    // 빈칸([아이 이름] 등)에 넣을 값 / as_is: 빈칸이 아니니 그대로 보내기
    fill: z.record(z.string().max(80), z.string().max(500)).optional(), as_is: z.boolean().optional() }).optional(),
});

const draftOf = async (db: PoolClient, id: string) => {
  const d = (await db.query<{ content: string | null; title: string }>(
    `SELECT t.title, (SELECT content FROM deliverables d WHERE CASE WHEN a.payload ? 'deliverableId' THEN d.id::text = a.payload->>'deliverableId' ELSE d.task_id = t.id END ORDER BY version DESC LIMIT 1) AS content
       FROM approval_requests a JOIN tasks t ON t.id = a.task_id WHERE a.id = $1`, [id])).rows[0];
  return d?.content ? mailDraft(d.content, d.title, await knownNames(db)) : null;
};

// 메일로 나갈 제목·본문·빈칸 미리 보기
export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => ({ draft: await draftOf(db, id) }));
  });
}

// 결재함: 승인 / 반려 (반려 시 한 줄 의견을 남기면 그 의견을 반영해 다시 작성)
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.approve && b.send?.email?.length && !b.send.as_is) {
        const d = await draftOf(db, id);
        const left = d ? findBlanks(fillBlanks(`${b.send.subject || d.subject}\n${d.body}`, b.send.fill)) : [];
        if (left.length) throw new HttpError(400, tx("아직 채우지 않은 빈칸이 있어서 보내지 않았어요: {0}", [left.slice(0, 5).join(", ")]));
      }
      const { rowCount } = await db.query(
        `UPDATE approval_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4
          WHERE id = $1 AND status = 'pending'`, [id, b.approve ? "approved" : "rejected", s.userId, b.note || null]);
      if (rowCount && b.approve && b.send) await db.query(`UPDATE approval_requests SET payload = payload || jsonb_build_object('send', $2::jsonb) WHERE id = $1`, [id, JSON.stringify(b.send)]);
      if (!rowCount) throw new HttpError(409, "이미 처리된 결재예요.");
      await enqueue(db, s.tenantId, "approval.after", { approvalId: id }, 0);
      return { ok: true };
    });
  });
}
