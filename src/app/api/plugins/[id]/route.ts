import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { originOf } from "@/lib/integrations";
import { login } from "@/lib/plugins/login";
import { needLogin, plainPlugin, sealSecret, withPlugin } from "@/lib/plugins/mcp";
import { pluginRow, targetOf } from "@/lib/plugins/use";

type P = { params: Promise<{ id: string }> };
const one = async (tenantId: string, id: string) => {
  const r = z.uuid().safeParse(id).success ? await withTenant(tenantId, (db) => pluginRow(db, id)) : undefined;
  if (!r) throw new HttpError(404, "플러그인을 찾을 수 없어요.");
  return r;
};
const Body = z.object({ enabled: z.boolean().optional(), write_mode: z.enum(["off", "ask", "auto"]).optional(), autosave: z.boolean().optional() });

// 켜기·끄기, 만들기·바꾸기를 어떻게 할지 (안 함 · 결재 · 바로)
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), r = await one(s.tenantId, (await params).id), b = await body(req, Body);
    await withTenant(s.tenantId, (db) => db.query(`UPDATE plugins SET enabled = COALESCE($2, enabled), write_mode = COALESCE($3, write_mode),
      config = CASE WHEN $4::boolean IS NULL OR kind <> 'folder' THEN config ELSE config || jsonb_build_object('autosave', $4::boolean) END WHERE id = $1`, [r.id, b.enabled ?? null, b.write_mode ?? null, b.autosave ?? null]));
    return { ok: true };
  });
}
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), r = await one(s.tenantId, (await params).id);
    await withTenant(s.tenantId, (db) => db.query(`DELETE FROM plugins WHERE id = $1`, [r.id]));
    return { ok: true };
  });
}
// 되는지 확인 (도구 목록도 새로 받는다). 로그인이 끝났으면 로그인 주소를 돌려준다
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), r = await one(s.tenantId, (await params).id), t = targetOf(r);
    const relogin = r.kind === "remote" && !t.secret.token;
    try {
      if (r.status === "login" && !t.secret.tokens && relogin) return { ok: true, ...(await login(s.tenantId, r.id, t, originOf(req))) };
      const tools = await withPlugin(t, (_c, list) => list());
      await withTenant(s.tenantId, (db) => db.query(`UPDATE plugins SET tools = $2, status = 'ready', last_error = NULL, secret_enc = $3 WHERE id = $1`, [r.id, JSON.stringify(tools), sealSecret(t.secret)]));
      return { ok: true, tools: tools.length };
    } catch (e) {
      if (relogin && needLogin(e)) return { ok: true, ...(await login(s.tenantId, r.id, t, originOf(req))) };
      const msg = plainPlugin(e);
      await withTenant(s.tenantId, (db) => db.query(`UPDATE plugins SET last_error = $2 WHERE id = $1`, [r.id, msg.slice(0, 300)]));
      throw new HttpError(400, msg);
    }
  });
}
