import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { originOf } from "@/lib/integrations";
import { isLocal } from "@/lib/mode";
import { checkUrl } from "@/lib/net-guard";
import { checkFolder, createWiki } from "@/lib/plugins/folder";
import { needLogin, plainPlugin, sealSecret, withPlugin, type Target } from "@/lib/plugins/mcp";
import { login } from "@/lib/plugins/login";
import { pluginRows } from "@/lib/plugins/use";

// 플러그인 목록 (비밀은 돌려주지 않는다)
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    return { local: isLocal(), redirect: `${originOf(req)}/api/plugins/oauth/callback`,
      plugins: (await withTenant(s.tenantId, pluginRows)).map(({ secret_enc: _s, ...p }) => ({ ...p, tools: p.tools.map(({ schema: _x, ...t }) => t) })) };
  });
}

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("remote"), name: z.string().trim().min(1).max(60), url: z.string().trim().max(400), token: z.string().trim().max(2000).optional(),
    client_id: z.string().trim().max(300).optional(), client_secret: z.string().trim().max(500).optional() }),
  z.object({ kind: z.literal("local"), name: z.string().trim().min(1).max(60), command: z.string().trim().min(1).max(600), env: z.record(z.string().regex(/^[A-Za-z_]\w{0,60}$/), z.string().max(2000)).optional() }),
  z.object({ kind: z.literal("folder"), name: z.string().trim().min(1).max(60), path: z.string().trim().min(1).max(1000), /** 이 폴더 안에 새 위키를 만든다 */ create: z.string().trim().min(1).max(60).optional(), autosave: z.boolean().default(false) }),
]);
/** 따옴표를 살려서 명령 한 줄을 나눈다 (셸을 거치지 않으므로 다른 명령을 끼워 넣을 수 없다) */
const split = (line: string) => (line.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((x) => x.replace(/^(["'])(.*)\1$/, "$2"));

// 연결하기: 실제로 붙어 보고 쓸 수 있는 도구를 받아 온다. 로그인이 필요하면 로그인 주소를 돌려준다
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (b.kind !== "remote" && !isLocal()) throw new HttpError(400, "내 컴퓨터의 폴더와 프로그램은 혼자 쓰는 설치형에서만 연결할 수 있어요.");
    const n = (await withTenant(s.tenantId, pluginRows)).filter((p) => p.name !== b.name).length;
    if (n >= 20) throw new HttpError(400, "플러그인은 20개까지 연결할 수 있어요. 안 쓰는 것을 끊어 주세요.");
    const t: Target = { kind: b.kind, config: {}, secret: {} };
    if (b.kind === "remote") {
      t.config = { url: checkUrl(/^https?:\/\//i.test(b.url) ? b.url : `https://${b.url}`) };
      if (b.token) t.secret.token = b.token.replace(/^Bearer\s+/i, "");
    } else if (b.kind === "local") {
      const [command, ...args] = split(b.command);
      t.config = { command, args }; if (b.env) t.secret.env = b.env;
    } else t.config = { path: b.create ? await createWiki(b.path, b.create) : await checkFolder(b.path), autosave: b.autosave };

    const save = (status: "ready" | "login", tools: unknown[]) => withTenant(s.tenantId, async (db) => (await db.query<{ id: string }>(
      `INSERT INTO plugins (tenant_id, name, kind, config, secret_enc, tools, status) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (tenant_id, name) DO UPDATE SET kind = EXCLUDED.kind, config = EXCLUDED.config, secret_enc = EXCLUDED.secret_enc, tools = EXCLUDED.tools, status = EXCLUDED.status, enabled = true, last_error = NULL
       RETURNING id`, [s.tenantId, b.name, b.kind, JSON.stringify(t.config), sealSecret(t.secret), JSON.stringify(tools), status])).rows[0].id);
    if (!(b.kind === "remote" && b.client_id)) {
      try {
        const tools = await withPlugin(t, (_c, list) => list());
        if (!tools.length) throw new HttpError(400, "연결은 됐지만 쓸 수 있는 도구가 없어요.");
        return { ok: true, id: await save("ready", tools), tools: tools.length };
      } catch (e) {
        if (b.kind !== "remote" || !needLogin(e)) throw new HttpError(400, plainPlugin(e));
        if (b.token) throw new HttpError(400, "토큰이 맞지 않아요. 다시 복사해 붙여 넣어 주세요.");
      }
    } else t.secret.client = { client_id: b.client_id, ...(b.client_secret ? { client_secret: b.client_secret } : {}) };
    // 로그인이 필요한 곳
    const id = await save("login", []);
    return { ok: true, id, ...(await login(s.tenantId, id, t, originOf(req))) };
  });
}
