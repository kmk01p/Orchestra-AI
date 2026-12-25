import "server-only";
import { withTenant } from "../db";
import { makeState, NeedClient, sealSecret, startLogin, type Target } from "./mcp";

/** 로그인 주소 만들기. 앱을 미리 등록해야 하는 곳이면 need_client 와 등록할 '돌아올 주소'를 알려 준다 */
export async function login(tenantId: string, id: string, t: Target, origin: string): Promise<{ next?: string; need_client?: boolean; redirect: string }> {
  const redirect = `${origin}/api/plugins/oauth/callback`;
  if (t.secret.redirect && t.secret.redirect !== redirect && t.secret.client && "redirect_uris" in t.secret.client) delete t.secret.client; // 주소가 바뀌면 다시 등록
  t.secret.redirect = redirect;
  try {
    const next = await startLogin(t, makeState(tenantId, id));
    await withTenant(tenantId, (db) => db.query(`UPDATE plugins SET secret_enc = $2, status = 'login' WHERE id = $1`, [id, sealSecret(t.secret)]));
    return next ? { next, redirect } : { redirect };
  } catch (e) { if (e instanceof NeedClient) return { need_client: true, redirect }; throw e; }
}
