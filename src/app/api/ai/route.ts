import { tx } from "@/lib/i18n";
import { z } from "zod";
import { listModels, pickModels, PROVIDERS, hint, sealKey, ProviderError, type Provider } from "@/lib/ai/providers";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";

// 여러 사람이 함께 쓰는 서버에서 '내부 주소'를 막는다 (서버가 남의 내부망을 대신 부르는 것 방지). 혼자 쓰는 설치형은 켜도 된다.
const privateUrlsAllowed = () => process.env.ALLOW_PRIVATE_AI_URLS === "1" || process.env.NODE_ENV !== "production";

// 🤖 AI 연결 목록 (키는 절대 돌려주지 않고 끝 4자리만)
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({
      connections: (await db.query(
        `SELECT id, provider, base_url, key_hint, models, priority, enabled, last_error, last_ok_at, created_at
           FROM ai_connections ORDER BY priority, created_at`)).rows.map((c) => ({ ...c, name: PROVIDERS[c.provider as Provider].name, free: PROVIDERS[c.provider as Provider].free })),
      server_key: !!process.env.ANTHROPIC_API_KEY,
    }));
  });
}

const Body = z.object({
  provider: z.enum(["gemini", "groq", "openrouter", "anthropic", "custom"]),
  key: z.string().trim().max(400).default(""),
  base_url: z.string().trim().url().max(300).optional(),
  model: z.string().trim().max(120).optional(),
});

// 연결하기: 키로 모델 목록을 받아 보고(=키 확인), 난이도별 모델을 골라 잠가서 저장
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    const p = b.provider as Provider;
    if (p !== "custom" && b.key.length < 10) throw new HttpError(400, "키를 붙여 넣어 주세요.");
    if (p === "custom" && !b.base_url) throw new HttpError(400, "주소를 적어 주세요. 예: http://localhost:11434/v1");
    if (p === "custom" && b.base_url && !privateUrlsAllowed()) {
      const u = new URL(b.base_url);
      if (u.protocol !== "https:" || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd])/i.test(u.hostname))
        throw new HttpError(400, "이 서버에서는 내부 주소(내 컴퓨터 등)를 쓸 수 없어요. https 공개 주소를 적어 주세요. (직접 설치한 서버라면 ALLOW_PRIVATE_AI_URLS=1)");
    }
    const looks = PROVIDERS[p].keyLooksLike;
    if (looks && !looks.test(b.key)) throw new HttpError(400, tx("{0} 키 모양이 아니에요. 다른 곳의 키를 붙여 넣지 않았는지 확인해 주세요.", [PROVIDERS[p].name]));
    let ids: string[];
    try { ids = await listModels(p, b.key, b.base_url); }
    catch (e) { throw new HttpError(400, e instanceof ProviderError ? e.message : "연결하지 못했어요. 인터넷이나 주소를 확인해 주세요."); }
    if (p === "custom" && b.model) ids = [b.model, ...ids.filter((i) => i !== b.model)];
    const models = pickModels(p, ids);
    if (p !== "anthropic" && !models.light.length) throw new HttpError(400, p === "openrouter" ? "무료(:free) 모델을 찾지 못했어요." : "쓸 수 있는 모델을 찾지 못했어요.");
    return withTenant(s.tenantId, async (db) => {
      const n = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ai_connections`)).rows[0].n;
      await db.query(
        `INSERT INTO ai_connections (tenant_id, provider, base_url, key_enc, key_hint, models, priority, last_ok_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now())
         ON CONFLICT (tenant_id, provider) DO UPDATE SET base_url = EXCLUDED.base_url, key_enc = EXCLUDED.key_enc, key_hint = EXCLUDED.key_hint,
           models = EXCLUDED.models, enabled = true, last_error = NULL, last_ok_at = now()`,
        [s.tenantId, p, p === "custom" ? b.base_url : null, sealKey(b.key), b.key ? hint(b.key) : "(키 없음)", models, n]);
      return { ok: true, models };
    });
  });
}
