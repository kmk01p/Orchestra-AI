import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { shareAI } from "@/lib/projects";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { chat, listModels, openKey, pickModels, type Provider, type TierModels } from "@/lib/ai/providers";
import { plain } from "@/lib/llm";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ enabled: z.boolean().optional(), first: z.boolean().optional(), paid: z.boolean().optional(),
  models: z.object({ reasoning: z.string().trim().min(1).max(120), coding: z.string().trim().min(1).max(120), light: z.string().trim().min(1).max(120) }).optional() });

// 이 연결로 쓸 수 있는 모델 이름 전부 (직접 고르기용)
export async function GET(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "연결을 찾을 수 없어요.");
    const c = await withTenant(s.tenantId, async (db) => (await db.query<{ provider: Provider; base_url: string | null; key_enc: string }>(
      `SELECT provider, base_url, key_enc FROM ai_connections WHERE id = $1`, [id])).rows[0]);
    if (!c) throw new HttpError(404, "연결을 찾을 수 없어요.");
    try { return { models: (await listModels(c.provider, openKey(c.key_enc), c.base_url)).sort().slice(0, 500) }; }
    catch { return { models: [] }; }
  });
}

// 켜기/끄기, [먼저 쓰기]
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    const b = await body(req, Body);
    await withTenant(s.tenantId, async (db) => {
      if (b.enabled !== undefined) await db.query(`UPDATE ai_connections SET enabled = $2 WHERE id = $1`, [id, b.enabled]);
      if (b.paid !== undefined) await db.query(`UPDATE ai_connections SET paid = $2 WHERE id = $1 AND provider = 'custom'`, [id, b.paid]);
      // 고른 모델을 맨 앞에. 원래 있던 것은 그 모델이 막힐 때를 위해 뒤에 남긴다
      if (b.models) {
        const old = (await db.query<{ models: TierModels }>(`SELECT models FROM ai_connections WHERE id = $1`, [id])).rows[0]?.models;
        const next = Object.fromEntries((["reasoning", "coding", "light"] as const).map((t) => [t, [...new Set([b.models![t], ...(old?.[t] ?? [])])].slice(0, 2)]));
        await db.query(`UPDATE ai_connections SET models = $2, last_error = NULL WHERE id = $1`, [id, next]);
      }
      if (b.first) await db.query(`UPDATE ai_connections SET priority = (SELECT COALESCE(min(priority), 0) - 1 FROM ai_connections) WHERE id = $1`, [id]);
    });
    await shareAI(s);
    return { ok: true };
  });
}

// 연결 끊기 (잠가 둔 키도 함께 지움)
export async function DELETE(_: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    await withTenant(s.tenantId, (db) => db.query(`DELETE FROM ai_connections WHERE id = $1`, [id]));
    await shareAI(s);
    return { ok: true };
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
