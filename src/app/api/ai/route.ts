import { tx } from "@/lib/i18n";
import { z } from "zod";
import { chat, listModels, pickModels, PROVIDERS, hint, sealKey, ProviderError, type Provider } from "@/lib/ai/providers";
import { catalogById, findBase, isHome, pickByName } from "@/lib/ai/catalog";
import { localConn } from "@/lib/ai/local";
import { guessByKey } from "@/lib/ai/catalog-list";
import { plain } from "@/lib/llm";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { checkUrl } from "@/lib/net-guard";
import { shareAI } from "@/lib/projects";
import { body, handle, HttpError } from "@/lib/http";

// 🤖 AI 연결 목록 (키는 절대 돌려주지 않고 끝 4자리만)
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({
      connections: (await db.query(
        `SELECT id, provider, base_url, key_hint, models, priority, enabled, last_error, last_ok_at, created_at, label, paid
           FROM ai_connections ORDER BY priority, created_at`)).rows.map((c) => ({ ...c, name: c.label || PROVIDERS[c.provider as Provider].name, free: PROVIDERS[c.provider as Provider].free && !c.paid })),
      server_key: !!process.env.ANTHROPIC_API_KEY,
      local: !!(await localConn()), // 내 컴퓨터에서 도는 AI가 준비됐는지
    }));
  });
}

const Body = z.object({
  provider: z.enum(["gemini", "groq", "openrouter", "anthropic", "custom"]).optional(), // 비우면 키 모양으로 알아본다
  catalog: z.string().trim().max(80).optional(), // 목록에서 고른 AI
  key: z.string().trim().max(400).default(""),
  base_url: z.string().trim().max(300).optional(),
  model: z.string().trim().max(120).optional(),
  label: z.string().trim().max(60).optional(),
  paid: z.boolean().optional(),
});

// 연결하기: 키로 모델 목록을 받아 보고(=키 확인), 난이도별 모델을 골라 잠가서 저장
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (!b.provider && !b.catalog && !b.base_url) {
      const g = guessByKey(b.key);
      if (!g) throw new HttpError(400, "이 키가 어느 회사 것인지 알아보지 못했어요. 회사 이름으로 찾거나 주소를 적어 주세요.");
      if ("provider" in g) b.provider = g.provider as Exclude<Provider, "local">; else b.catalog = g.catalog;
    }
    const p: Exclude<Provider, "local"> = b.provider && b.provider !== "custom" ? b.provider : "custom";
    if (p !== "custom" && b.key.length < 10) throw new HttpError(400, "키를 붙여 넣어 주세요.");
    const looks = PROVIDERS[p].keyLooksLike;
    if (looks && !looks.test(b.key)) throw new HttpError(400, tx("{0} 키 모양이 아니에요. 다른 곳의 키를 붙여 넣지 않았는지 확인해 주세요.", [PROVIDERS[p].name]));
    const c = p === "custom" ? await anyAI(b) : await known(p, b.key);
    await withTenant(s.tenantId, async (db) => {
      const n = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ai_connections`)).rows[0].n;
      if (n >= 20) throw new HttpError(400, "AI는 20개까지 연결할 수 있어요. 안 쓰는 것을 끊어 주세요.");
      await db.query(
        `INSERT INTO ai_connections (tenant_id, provider, slot, label, paid, base_url, key_enc, key_hint, models, priority, last_ok_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now())
         ON CONFLICT (tenant_id, provider, slot) DO UPDATE SET label = EXCLUDED.label, paid = EXCLUDED.paid, base_url = EXCLUDED.base_url, key_enc = EXCLUDED.key_enc,
           key_hint = EXCLUDED.key_hint, models = EXCLUDED.models, enabled = true, last_error = NULL, last_ok_at = now()`,
        [s.tenantId, p, c.slot, c.label, c.paid, c.base, sealKey(b.key), b.key ? hint(b.key) : "(키 없음)", c.models, n]);
    });
    await shareAI(s); // 내 다른 프로젝트도 이 AI를 함께 쓴다
    return { ok: true, models: c.models, name: c.label || PROVIDERS[p].name, note: c.note };
  });
}

type Found = { slot: string; label: string; paid: boolean; base: string | null; models: ReturnType<typeof pickModels>; note?: string };

async function known(p: Provider, key: string): Promise<Found> {
  let ids: string[];
  try { ids = await listModels(p, key); }
  catch (e) { throw new HttpError(400, e instanceof ProviderError ? e.message : "연결하지 못했어요. 인터넷이나 주소를 확인해 주세요."); }
  const models = pickModels(p, ids);
  if (p !== "anthropic" && !models.light.length) throw new HttpError(400, p === "openrouter" ? "무료(:free) 모델을 찾지 못했어요." : "쓸 수 있는 모델을 찾지 못했어요.");
  return { slot: "", label: "", paid: false, base: null, models };
}

/** 어떤 AI든: 목록에서 고른 곳이나 적어 준 주소에 가서, 되는 자리와 모델을 찾고 짧게 한 번 말을 걸어 확인한다 */
async function anyAI(b: z.infer<typeof Body>): Promise<Found> {
  const item = b.catalog ? await catalogById(b.catalog) : null;
  if (b.catalog && !item) throw new HttpError(404, "목록에서 그 AI를 찾지 못했어요. 주소를 직접 적어 주세요.");
  const typed = b.base_url || item?.base;
  if (!typed) throw new HttpError(400, "주소를 적어 주세요. 예: http://localhost:11434/v1");
  const url = checkUrl(/^https?:\/\//i.test(typed) ? typed : `${isHome(`http://${typed}`) ? "http" : "https"}://${typed}`);
  const { base, ids: got, error } = await findBase(url, b.key);
  if (error && [401, 403].includes(error.status)) throw new HttpError(400, b.key ? "키가 맞지 않아요. 다시 복사해 붙여 넣어 주세요." : "이 AI는 키가 있어야 해요. 키를 붙여 넣어 주세요.");
  const home = isHome(base), paid = b.paid ?? (item ? !home : false);
  const names = item?.models ?? [];
  let ids = got.length ? got : [...names, ...(item?.free ?? [])];
  if (item && !paid && !home && item.free.length) ids = ids.filter((i) => item.free.includes(i)).concat(got.length ? [] : item.free); // 무료 모델만
  if (!ids.length && !b.model) throw new HttpError(400, home ? "내 컴퓨터의 AI를 찾지 못했어요. Ollama나 LM Studio가 켜져 있는지, 모델을 받아 두었는지 확인해 주세요."
    : "이 AI는 모델 목록을 알려 주지 않아요. '모델 이름' 칸에 쓸 모델을 적어 주세요. (그 회사 안내 문서에 있어요)");
  const auto = pickByName([...new Set(ids)], names);
  const models = b.model ? { reasoning: [b.model], coding: [b.model], light: [b.model] } : auto;
  let note: string | undefined, last: unknown = null, ok = false;
  for (const model of [...new Set([...models.light, ...models.coding, ...models.reasoning])].slice(0, 3)) {
    try { await chat("custom", b.key, model, [{ role: "user", content: "'네' 한 글자로만 답하세요." }], 200, { customBase: base }); ok = true; break; }
    catch (e) {
      last = e;
      if (e instanceof ProviderError && [401, 403].includes(e.status)) throw new HttpError(400, "키가 맞지 않아요. 다시 복사해 붙여 넣어 주세요.");
    }
  }
  if (!ok) {
    if (!got.length) throw new HttpError(400, tx("연결해 봤지만 답이 오지 않았어요. {0}", [plain(last)]));
    note = tx("연결은 됐는데 시험 삼아 말을 걸어 보니 답이 오지 않았어요. 잔액이나 모델을 확인해 주세요. ({0})", [plain(last).slice(0, 140)]);
  }
  return { slot: base.slice(0, 200), label: b.label || item?.name || new URL(base).host, paid, base, models, note };
}
