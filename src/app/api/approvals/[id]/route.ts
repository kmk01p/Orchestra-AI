import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { body, handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const Body = z.object({
  approve: z.boolean(), note: z.string().trim().max(500).optional(),
  // 외부 발송 결재: 어디로 보낼지 (연결해 둔 곳만)
  send: z.object({ slack: z.boolean().optional(), kakao: z.boolean().optional(), email: z.array(z.email()).max(20).optional(), subject: z.string().trim().max(200).optional() }).optional(),
});

// 결재함: 승인 / 반려 (반려 시 한 줄 의견을 남기면 그 의견을 반영해 다시 작성)
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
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
