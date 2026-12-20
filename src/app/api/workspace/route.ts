import { cookies } from "next/headers";
import { clearLangCache } from "@/lib/i18n-server";
import { requireTenant, requireUser } from "@/lib/auth";
import { isLang } from "@/lib/i18n";
import { pool, withTenant } from "@/lib/db";
import { handle } from "@/lib/http";

// 가입 직후: 빈 워크스페이스를 먼저 만든다 (AI 연결을 조직 만들기보다 먼저 하기 위해). 이미 있으면 그대로.
export async function POST() {
  return handle(async () => {
    const s = await requireUser();
    if (s.tenantId) return { ok: true, created: false };
    await pool.query("SELECT create_workspace($1,$2,$3)", [s.tokenHash, "내 회사", "company"]);
    // 첫 화면에서 고른 언어를 회사 언어로 (AI 팀도 그 언어로 일한다)
    const lang = (await cookies()).get("orch_lang")?.value;
    if (lang && isLang(lang) && lang !== "ko") {
      const t = await requireTenant();
      await withTenant(t.tenantId, (db) => db.query(`UPDATE tenants SET language = $1`, [lang]));
      clearLangCache(t.tenantId);
    }
    return { ok: true, created: true };
  });
}
