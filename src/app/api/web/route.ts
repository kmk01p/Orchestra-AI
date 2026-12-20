import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { builtinSearch, engineOf, perDay, saveWebSettings, search, searchWith, usedToday, webSettings } from "@/lib/web";

// 웹 검색 설정: 켜고 끄기, Tavily·Brave 키(선택), 시험 검색
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => {
      const w = await webSettings(db);
      return { enabled: w.enabled, provider: w.provider, hint: w.key ? `••••${w.key.slice(-4)}` : null,
        engine: engineOf(w), builtin: !!builtinSearch(), used: await usedToday(db), per_day: perDay() };
    });
  });
}

const Put = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(["auto", "tavily", "brave"]).optional(),
  key: z.string().trim().min(8).max(200).nullable().optional(),
});
export async function PUT(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Put);
    return withTenant(s.tenantId, async (db) => {
      if (b.key && b.provider && b.provider !== "auto") {
        // 키를 넣으면 먼저 한 번 검색해 보고, 되면 저장
        try { await searchWith(b.provider, b.key, "orchestra", 1); }
        catch (e) { throw new HttpError(400, (e as Error).message); }
      }
      await saveWebSettings(db, { enabled: b.enabled, provider: b.provider, key: b.provider === "auto" ? null : b.key });
      return { ok: true };
    });
  });
}

const Post = z.object({ q: z.string().trim().min(2).max(120) });
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Post);
    return withTenant(s.tenantId, async (db) => {
      try { return { hits: await search(db, b.q, { n: 5 }) }; }
      catch (e) { throw new HttpError(400, (e as Error).message); }
    });
  });
}
