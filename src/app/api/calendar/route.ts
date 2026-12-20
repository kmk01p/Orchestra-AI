import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { originOf } from "@/lib/integrations";

// 팀 일정 목록 + 구독 주소가 있는지
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({
      events: (await db.query(`SELECT id, title, starts_at, minutes, note, created_by FROM calendar_events WHERE starts_at > now() - interval '30 days' ORDER BY starts_at LIMIT 200`)).rows,
      subscribed: !!(await db.query(`SELECT calendar_token_hash FROM tenants WHERE id = current_tenant_id()`)).rows[0]?.calendar_token_hash,
    }));
  });
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), title: z.string().trim().min(1).max(200), starts_at: z.iso.datetime({ offset: true }), minutes: z.number().int().min(0).max(1440).default(60), note: z.string().trim().max(1000).default("") }),
  // 구독 주소 새로 만들기 (예전 주소는 더 이상 안 열린다). 주소는 이때 한 번만 보여 준다
  z.object({ action: z.literal("token") }),
  z.object({ action: z.literal("revoke") }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.action === "add") {
        const n = (await db.query(`SELECT count(*)::int n FROM calendar_events`)).rows[0].n;
        if (n >= 500) throw new HttpError(409, "일정은 500개까지 둘 수 있어요. 지난 일정을 지워 주세요.");
        const r = (await db.query(`INSERT INTO calendar_events (tenant_id, title, starts_at, minutes, note) VALUES (current_tenant_id(), $1, $2, $3, $4) RETURNING id`,
          [b.title, b.starts_at, b.minutes, b.note])).rows[0];
        return { ok: true, id: r.id };
      }
      if (b.action === "revoke") { await db.query(`UPDATE tenants SET calendar_token_hash = NULL WHERE id = current_tenant_id()`); return { ok: true }; }
      const token = randomBytes(24).toString("base64url");
      await db.query(`UPDATE tenants SET calendar_token_hash = $1 WHERE id = current_tenant_id()`, [createHash("sha256").update(token).digest("hex")]);
      return { ok: true, url: `${originOf(req)}/api/calendar/feed/${token}.ics` };
    });
  });
}
