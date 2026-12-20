import { createHash } from "node:crypto";
import { pool, withTenant } from "@/lib/db";
import { buildIcs, type CalEvent, type CalRoutine } from "@/lib/calendar";
import { tx } from "@/lib/i18n";

type P = { params: Promise<{ token: string }> };
// 캘린더 앱이 로그인 없이 읽어 가는 주소. 비밀 토큰이 맞을 때만 그 회사 일정을 준다
export async function GET(_: Request, { params }: P) {
  const { token } = await params;
  const t = token.replace(/\.ics$/, "");
  if (!/^[\w-]{20,64}$/.test(t)) return new Response("not found", { status: 404 });
  const id = (await pool.query<{ id: string | null }>(`SELECT tenant_by_calendar_token($1) AS id`, [createHash("sha256").update(t).digest("hex")])).rows[0]?.id;
  if (!id) return new Response("not found", { status: 404 });
  const ics = await withTenant(id, async (db) => {
    const name = (await db.query<{ name: string }>(`SELECT name FROM tenants WHERE id = current_tenant_id()`)).rows[0]?.name ?? "Orchestra";
    const events = (await db.query<CalEvent>(`SELECT id, title, starts_at, minutes, note FROM calendar_events WHERE starts_at > now() - interval '90 days' ORDER BY starts_at LIMIT 500`)).rows;
    const routines = (await db.query<CalRoutine>(`SELECT r.id, r.text, to_char(r.at_time, 'HH24:MI') AS at_time, r.days, r.tz, b.name AS bot
                                                    FROM routines r JOIN manager_bots b ON b.id = r.bot_id WHERE r.enabled AND b.status = 'active'`)).rows;
    return buildIcs(tx("{0} 팀 일정", [name]), events.map((e) => ({ ...e, starts_at: new Date(e.starts_at).toISOString() })), routines, { routine: tx("[매일 하는 일]") });
  });
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
}
