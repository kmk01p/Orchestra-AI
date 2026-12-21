import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { chat, listModels, openKey, pickModels, type Provider, type TierModels } from "@/lib/ai/providers";
import { plain } from "@/lib/llm";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ enabled: z.boolean().optional(), first: z.boolean().optional() });

// 켜기/끄기, [먼저 쓰기]
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.enabled !== undefined) await db.query(`UPDATE ai_connections SET enabled = $2 WHERE id = $1`, [id, b.enabled]);
      if (b.first) await db.query(`UPDATE ai_connections SET priority = (SELECT COALESCE(min(priority), 0) - 1 FROM ai_connections) WHERE id = $1`, [id]);
      return { ok: true };
    });
  });
}

// 연결 끊기 (잠가 둔 키도 함께 지움)
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    return withTenant(s.tenantId, async (db) => { await db.query(`DELETE FROM ai_connections WHERE id = $1`, [id]); return { ok: true }; });
  });
}

// 다시 확인: 저장해 둔 키로 아주 짧은 글을 한 번 부탁해 본다 (모델 목록도 새로 받는다)
export async function POST(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "연결을 찾을 수 없어요.");
    const c = await withTenant(s.tenantId, async (db) => (await db.query<{ provider: Provider; base_url: string | null; key_enc: string; models: TierModels }>(
      `SELECT provider, base_url, key_enc, models FROM ai_connections WHERE id = $1`, [id])).rows[0]);
    if (!c) throw new HttpError(404, "연결을 찾을 수 없어요.");
    const save = (err: string | null, models?: TierModels) => withTenant(s.tenantId, (db) => db.query(
      `UPDATE ai_connections SET last_error = $2, last_ok_at = CASE WHEN $2::text IS NULL THEN now() ELSE last_ok_at END, models = COALESCE($3, models) WHERE id = $1`, [id, err, models ?? null]));
    try {
      const key = openKey(c.key_enc);
      const ids = await listModels(c.provider, key, c.base_url);
      if (c.provider === "anthropic") { await save(null); return { ok: true, model: "Claude" }; }
      const picked = c.provider === "custom" ? c.models : pickModels(c.provider, ids);
      const models = picked.light.length ? picked : c.models;
      let last: unknown = null;
      for (const model of [...new Set([...models.light, ...models.coding])].slice(0, 3)) {
        try {
          const r = await chat(c.provider, key, model, [{ role: "user", content: "'네' 한 글자로만 답하세요." }], 200, { customBase: c.base_url });
          if (!r.text.trim()) throw new Error(tx("빈 답이 왔어요"));
          await save(null, models);
          return { ok: true, model };
        } catch (e) { last = e; }
      }
      throw last;
    } catch (e) {
      const msg = plain(e);
      await save(msg.slice(0, 300));
      throw new HttpError(400, msg);
    }
  });
}
