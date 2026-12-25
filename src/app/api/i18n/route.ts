import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant, withTenantSteps } from "@/lib/db";
import { defaultLang } from "@/lib/mode";
import { body, handle, HttpError } from "@/lib/http";
import { EN, isLang, langInfo } from "@/lib/i18n";
import { clearLangCache, runInLang } from "@/lib/i18n-server";
import { callJSON } from "@/lib/llm";

/**
 * 화면 사전 (회사마다)
 * GET            → 회사 언어 + 번역해 둔 언어 목록
 * GET ?lang=vi   → 그 언어 사전
 * POST {lang}    → 연결한 AI로 영어 사전을 그 언어로 번역해서 저장 (이미 있으면 그대로)
 */
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const code = new URL(req.url).searchParams.get("lang");
    return withTenant(s.tenantId, async (db) => {
      if (code) {
        if (!isLang(code)) throw new HttpError(400, "모르는 언어예요.");
        const row = (await db.query<{ dict: Record<string, string> }>(`SELECT dict FROM ui_translations WHERE lang = $1`, [code])).rows[0];
        if (!row) throw new HttpError(404, "아직 번역하지 않은 언어예요.");
        // complete=false면 앱이 새로 바뀌어 아직 번역 안 한 글이 있다는 뜻 (화면이 뒤에서 채워 달라고 요청한다)
        return { dict: row.dict, complete: Number(row.dict[TRIED]) === Object.keys(EN).length };
      }
      const language = (await db.query<{ language: string }>(`SELECT language FROM tenants`)).rows[0]?.language ?? defaultLang();
      const translated = (await db.query<{ lang: string }>(`SELECT lang FROM ui_translations ORDER BY lang`)).rows.map((r) => r.lang);
      return { language, translated };
    });
  });
}

const Post = z.object({ lang: z.string().max(10) });
const Out = z.object({ items: z.array(z.object({ id: z.number().int(), text: z.string() })) });
const TRIED = "__tried"; // 사전 안에 '몇 개짜리 영어 사전을 번역해 봤는지' 적어 둔다 (앱이 업데이트되면 새 글만 번역)
const KEEP = "Orchestra, Gemini, Groq, OpenRouter, Ollama, LM Studio, Claude, Anthropic, Opus, Sonnet, Haiku, Docker, SOUL.md, API, AI, HTTPS, URL";

export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const { lang: code } = await body(req, Post);
    if (!isLang(code) || code === "ko" || code === "en") throw new HttpError(400, "AI로 번역할 언어를 골라 주세요.");
    const info = langInfo(code)!;
    const entries = Object.entries(EN); // [한국어 원문, 영어]
    // 1) 지금 앱의 글을 이미 모두 번역해 봤으면 그대로 (번역에 실패한 몇 개는 영어로 둔다: 같은 글을 계속 다시 부르지 않게)
    const have = await withTenant(s.tenantId, async (db) =>
      (await db.query<{ dict: Record<string, string>; keys: number }>(`SELECT dict, keys FROM ui_translations WHERE lang = $1`, [code])).rows[0]);
    if (have && Number(have.dict[TRIED]) === entries.length) return { dict: have.dict, count: have.keys, total: entries.length, cached: true };

    // 2) 빠진 것만 120개씩 나눠 번역 (동시에 3묶음)
    const dict: Record<string, string> = { ...(have?.dict ?? {}) };
    const todo = entries.filter(([ko]) => !dict[ko]);
    const chunks: [string, string][][] = [];
    for (let i = 0; i < todo.length; i += 120) chunks.push(todo.slice(i, i + 120));
    let failed = 0;
    const work = async (chunk: [string, string][]) => {
      try {
        const r = await withTenantSteps(s.tenantId, (db) => runInLang(code, () => callJSON({
          db, tier: "light", source: "manager", maxTokens: 8000, effort: "low", schema: Out,
          system: `You translate the user interface of a friendly app for non-technical people. Translate each English text into ${info.name} (${info.native}).
Rules: keep placeholders exactly as written ({0}, {1}, {n}); keep markdown symbols, emoji, line breaks, quotes and arrows; keep these names unchanged: ${KEEP}.
Use short, simple, warm everyday words, like talking to a friend. The Korean original is given only as context.
Return {"items":[{"id":<same id>,"text":"<translation>"}]} with every id.`,
          messages: [{ role: "user", content: JSON.stringify(chunk.map(([ko, en], id) => ({ id, en, ko }))) }],
        })));
        for (const it of r.data.items) {
          const src = chunk[it.id];
          if (!src || !it.text.trim()) continue;
          // 빈칸 표시가 빠진 번역은 버린다 (그 글은 영어로 보임)
          const need = src[1].match(/\{\w+\}/g) ?? [];
          if (need.every((p) => it.text.includes(p))) dict[src[0]] = it.text.slice(0, 2000);
        }
      } catch (e) {
        failed++;
        if (failed === 1) console.warn("[i18n] 번역 실패:", (e as Error).message.slice(0, 200));
      }
    };
    for (let i = 0; i < chunks.length; i += 3) await Promise.all(chunks.slice(i, i + 3).map(work));
    const count = Object.keys(dict).filter((k) => k !== TRIED).length;
    if (!failed) dict[TRIED] = String(entries.length); // 모두 시도했을 때만 표시 (실패한 묶음은 다음에 다시)
    if (!count) throw new HttpError(503, "AI가 번역하지 못했어요. 잠시 뒤 다시 해 보거나 다른 AI를 연결해 주세요.");
    await withTenant(s.tenantId, (db) => db.query(
      `INSERT INTO ui_translations (tenant_id, lang, dict, keys) VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, lang) DO UPDATE SET dict = EXCLUDED.dict, keys = EXCLUDED.keys, updated_at = now()`, [s.tenantId, code, dict, count]));
    clearLangCache(s.tenantId);
    return { dict, count, total: entries.length, cached: false };
  });
}
