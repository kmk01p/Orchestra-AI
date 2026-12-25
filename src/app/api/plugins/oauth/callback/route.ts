import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { isLocal } from "@/lib/mode";
import { tx } from "@/lib/i18n";
import { finishLogin, plainPlugin, readState, sealSecret, withPlugin } from "@/lib/plugins/mcp";
import { pluginRow, targetOf } from "@/lib/plugins/use";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title: string, text: string, ok: boolean) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<body style="font-family:-apple-system,'Malgun Gothic',sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#14161f"><main style="max-width:420px;padding:24px;text-align:center">
<div style="font-size:40px;color:${ok ? "#1240e0" : "#c2341d"}">${ok ? "&#10003;" : "!"}</div><h1 style="font-size:22px">${esc(title)}</h1><p style="line-height:1.6">${esc(text)}</p><p><a href="/office" style="color:#1240e0">${esc(tx("오케스트라로 돌아가기"))}</a></p></main></body>`,
{ status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } });

// 플러그인 로그인에서 돌아오는 곳. 실행파일로 쓰면 평소 쓰는 브라우저에서 돌아오므로, 서명한 표(state)로 어느 프로젝트인지 안다
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, st = readState(q.get("state") ?? "");
  if (!st) return page(tx("연결하지 못했어요"), tx("시간이 지났거나 잘못된 주소예요. 오케스트라에서 다시 로그인해 주세요."), false);
  // 여러 사람이 쓰는 서버에서는 로그인을 시작한 그 사람인지도 확인한다
  if (!isLocal()) { const s = await requireTenant().catch(() => null); if (s?.tenantId !== st.tenantId) return page(tx("연결하지 못했어요"), tx("로그인을 시작한 계정과 달라요."), false); }
  const r = await withTenant(st.tenantId, (db) => pluginRow(db, st.id));
  if (!r) return page(tx("연결하지 못했어요"), tx("플러그인을 찾을 수 없어요."), false);
  try {
    if (!q.get("code")) throw new Error(q.get("error") === "access_denied" ? tx("로그인을 취소했어요.") : tx("로그인이 끝나지 않았어요."));
    const t = targetOf(r);
    await finishLogin(t, q);
    const tools = await withPlugin(t, (_c, list) => list());
    await withTenant(st.tenantId, (db) => db.query(`UPDATE plugins SET secret_enc = $2, tools = $3, status = 'ready', last_error = NULL WHERE id = $1`, [r.id, sealSecret(t.secret), JSON.stringify(tools)]));
    return page(tx("{0} 연결 완료!", [r.name]), tx("이 창은 닫고 오케스트라로 돌아가면 돼요."), true);
  } catch (e) {
    const msg = plainPlugin(e);
    await withTenant(st.tenantId, (db) => db.query(`UPDATE plugins SET last_error = $2 WHERE id = $1`, [r.id, msg.slice(0, 300)]));
    return page(tx("연결하지 못했어요"), msg, false);
  }
}
