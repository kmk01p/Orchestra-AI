import { NextResponse } from "next/server";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { kakaoStateOk, kakaoToken, originOf, seal, sendKakao, unseal, type KakaoCfg } from "@/lib/integrations";
import { tx } from "@/lib/i18n";

// 카카오 로그인에서 돌아오는 곳: 받은 코드로 토큰을 받아 잠가 두고 오피스로 돌아간다
export async function GET(req: Request) {
  const u = new URL(req.url);
  const back = (q: string) => NextResponse.redirect(`${originOf(req)}/office?kakao=${q}`, 303);
  let tenantId: string;
  try { tenantId = (await requireTenant()).tenantId; } catch { return NextResponse.redirect(`${originOf(req)}/login`, 303); }
  const code = u.searchParams.get("code"), state = u.searchParams.get("state") ?? "";
  if (!code || !kakaoStateOk(tenantId, state)) return back(u.searchParams.get("error") === "access_denied" ? "denied" : "fail");
  try {
    await withTenant(tenantId, async (db) => {
      const row = (await db.query<{ config_sealed: string }>(`SELECT config_sealed FROM integrations WHERE kind = 'kakao'`)).rows[0];
      if (!row) throw new Error("no row");
      const cfg = await kakaoToken(unseal<KakaoCfg>(row.config_sealed), { grant_type: "authorization_code", redirect_uri: `${originOf(req)}/api/integrations/kakao/callback`, code });
      await db.query(`UPDATE integrations SET config_sealed = $1, last_error = NULL WHERE kind = 'kakao'`, [seal(cfg)]);
      try { await sendKakao(db, cfg, tx("오케스트라와 연결됐어요. 결재할 일이 생기면 여기로 알려 드릴게요.")); }
      catch (e) { await db.query(`UPDATE integrations SET last_error = $1 WHERE kind = 'kakao'`, [String((e as Error).message).slice(0, 300)]); }
    });
    return back("ok");
  } catch (e) {
    await withTenant(tenantId, (db) => db.query(`UPDATE integrations SET last_error = $1 WHERE kind = 'kakao'`, [String((e as Error).message).slice(0, 300)])).catch(() => {});
    return back("fail");
  }
}
