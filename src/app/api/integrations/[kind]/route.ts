import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { KINDS, notifyOwner, type Kind } from "@/lib/integrations";

type P = { params: Promise<{ kind: string }> };
const kindOf = async (params: P["params"]) => {
  const { kind } = await params;
  if (!KINDS.includes(kind as Kind)) throw new HttpError(404, "연결을 찾을 수 없어요.");
  return kind as Kind;
};
const Patch = z.object({ notify_approvals: z.boolean().optional(), notify_done: z.boolean().optional(), test: z.boolean().optional() });

// 알림 켜고 끄기 · 시험 알림 보내기
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const kind = await kindOf(params);
    const b = await body(req, Patch);
    return withTenant(s.tenantId, async (db) => {
      const r = (await db.query(`UPDATE integrations SET notify_approvals = COALESCE($2, notify_approvals), notify_done = COALESCE($3, notify_done)
                                   WHERE kind = $1 RETURNING notify_approvals`, [kind, b.notify_approvals ?? null, b.notify_done ?? null])).rowCount;
      if (!r) throw new HttpError(404, "연결을 찾을 수 없어요.");
      if (b.test) {
        await notifyOwner(db, "approval", tx("시험 알림이에요"), undefined, kind);
        const e = (await db.query(`SELECT last_error FROM integrations WHERE kind = $1`, [kind])).rows[0]?.last_error;
        if (e) throw new HttpError(400, e);
      }
      return { ok: true };
    });
  });
}

export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const kind = await kindOf(params);
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM integrations WHERE kind = $1`, [kind]); return { ok: true }; });
  });
}
