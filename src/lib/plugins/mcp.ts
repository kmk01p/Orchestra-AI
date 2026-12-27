import { VERSION } from "@/lib/version";
import "server-only";
/**
 * 플러그인 연결 (MCP: AI와 바깥 도구를 잇는 공통 약속). 캔바·노션·깃허브처럼 MCP 주소가 있는 곳은 코드를 고치지 않고 바로 붙는다.
 * - remote: 인터넷 주소. 키 없이 / 토큰 / 로그인(OAuth) 세 가지
 * - local: 내 컴퓨터에서 도는 프로그램 (혼자 쓰는 설치형에서만)
 * 쓸 때마다 연결하고 끝나면 닫는다.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { auth, Client, SSEClientTransport, StreamableHTTPClientTransport, UnauthorizedError, type OAuthClientProvider, type OAuthDiscoveryState, type Transport } from "@modelcontextprotocol/client";
import { sealKey, openKey } from "../ai/providers";
import { HttpError } from "../http";
import { tx } from "../i18n";
import { minutesText } from "../minutes";
import { isLocal } from "../mode";
import { guardedFetch, longFetch } from "../net-guard";
import { folderCall, FOLDER_TOOLS } from "./folder";
import { toolKind, type PluginKind, type PluginRow, type PluginTool } from "./types";

type Tokens = NonNullable<Awaited<ReturnType<OAuthClientProvider["tokens"]>>>;
type ClientInfo = NonNullable<Awaited<ReturnType<OAuthClientProvider["clientInformation"]>>>;
export type Secret = { token?: string; client?: ClientInfo; tokens?: Tokens; verifier?: string; redirect?: string; discovery?: OAuthDiscoveryState; env?: Record<string, string> };
export type Target = { kind: PluginKind; config: PluginRow["config"]; secret: Secret };
export const sealSecret = (s: Secret) => (Object.keys(s).length ? sealKey(JSON.stringify(s)) : null);
export const openSecret = (s: string | null): Secret => { try { return s ? JSON.parse(openKey(s)) as Secret : {}; } catch { return {}; } };

/** 로그인(OAuth) 기억 장치: 바뀐 것은 t.secret 에 담기고, 부른 쪽이 잠가서 저장한다 */
function oauth(t: Target, state = "", onUrl?: (u: string) => void): OAuthClientProvider {
  const s = t.secret;
  return {
    get redirectUrl() { return s.redirect; },
    get clientMetadata() { return { client_name: "Orchestra", redirect_uris: [s.redirect ?? ""], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }; },
    state: () => state,
    clientInformation: () => s.client,
    saveClientInformation: (c) => { s.client = c; },
    tokens: () => s.tokens,
    saveTokens: (k) => { s.tokens = k; },
    redirectToAuthorization: (u) => { if (!onUrl) throw new UnauthorizedError(); onUrl(u.toString()); },
    saveCodeVerifier: (v) => { s.verifier = v; },
    codeVerifier: () => s.verifier ?? "",
    saveDiscoveryState: (d: OAuthDiscoveryState) => { s.discovery = d; },
    discoveryState: () => s.discovery,
    invalidateCredentials: (w: string) => { if (w === "all" || w === "tokens") delete s.tokens; if (w === "all" || w === "discovery") delete s.discovery; },
  } as OAuthClientProvider;
}

const LIMIT = 25_000;
async function open(t: Target, long = false): Promise<Client> {
  const viaFetch = (long ? longFetch : guardedFetch) as typeof fetch;
  const make = () => new Client({ name: "orchestra", version: VERSION }, { capabilities: {} });
  if (t.kind === "local") {
    if (!isLocal()) throw new HttpError(400, "내 컴퓨터 프로그램은 혼자 쓰는 설치형에서만 연결할 수 있어요.");
    const { getDefaultEnvironment, StdioClientTransport } = await import("@modelcontextprotocol/client/stdio");
    const env = { ...getDefaultEnvironment(), ...(t.secret.env ?? {}) };
    // 맥에서 앱으로 켜면 터미널에서 되던 명령을 못 찾는 일이 있어 흔한 자리를 보태 준다
    if (process.platform !== "win32") env.PATH = [...new Set([...(env.PATH ?? "").split(":"), "/opt/homebrew/bin", "/usr/local/bin", `${process.env.HOME}/.local/bin`])].filter(Boolean).join(":");
    const c = make();
    await c.connect(new StdioClientTransport({ command: t.config.command!, args: t.config.args ?? [], env, stderr: "ignore" }), { timeout: 60_000 });
    return c;
  }
  const url = new URL(t.config.url!);
  const authProvider = t.secret.tokens ? oauth(t) : t.secret.token ? { token: async () => t.secret.token! } : undefined;
  const connect = async (tr: Transport) => { const c = make(); try { await c.connect(tr, { timeout: LIMIT }); return c; } catch (e) { await c.close().catch(() => {}); throw e; } };
  try { return await connect(new StreamableHTTPClientTransport(url, { authProvider, fetch: viaFetch })); }
  catch (e) {
    if (needLogin(e) || !/\b(400|404|405|406)\b/.test(String((e as Error).message))) throw e;
    return connect(new SSEClientTransport(url, { authProvider, fetch: viaFetch })); // 예전 방식만 되는 곳
  }
}
export const needLogin = (e: unknown) => UnauthorizedError.isInstance?.(e) || e instanceof UnauthorizedError || /\b401\b|unauthorized/i.test(String((e as Error)?.message));

/** 연결해서 일을 시키고 꼭 닫는다 */
export async function withPlugin<T>(t: Target, fn: (call: (tool: string, args: Record<string, unknown>) => Promise<string>, list: () => Promise<PluginTool[]>) => Promise<T>, waitMs = 90_000): Promise<T> {
  if (t.kind === "folder") {
    if (!isLocal()) throw new HttpError(400, "내 컴퓨터 폴더는 혼자 쓰는 설치형에서만 연결할 수 있어요.");
    return fn((n, a) => folderCall(t.config.path!, n, a), async () => FOLDER_TOOLS);
  }
  const c = await open(t, waitMs > 90_000);
  try {
    return await fn(async (name, args) => {
      const r = await c.callTool({ name, arguments: args }, { timeout: waitMs }).catch((e) => {
        if (waitMs > 90_000 && /timed? ?out/i.test(String((e as Error).message))) throw new HttpError(504, tx("정한 시간({0}) 안에 끝나지 않았어요. 더 보기 › 비용·안전에서 작업 시간을 늘릴 수 있어요.", [minutesText(Math.max(1, Math.round(waitMs / 60_000)))]));
        throw e;
      });
      const text = resultText(r as Parameters<typeof resultText>[0]);
      if ((r as { isError?: boolean }).isError) throw new Error(text.slice(0, 400) || tx("도구가 오류를 돌려줬어요."));
      return text;
    }, async () => {
      const { tools } = await c.listTools(undefined, { timeout: LIMIT });
      return tools.slice(0, 80).map((x) => {
        const k = toolKind(x.name, x.annotations ?? {});
        return { name: x.name, description: (x.description ?? x.title ?? "").replace(/\s+/g, " ").slice(0, 400), schema: slim(x.inputSchema) as Record<string, unknown>, ...k };
      });
    });
  } finally { await c.close().catch(() => {}); }
}
/** 도구 설명서가 너무 길면 줄인다 (무료 AI가 읽을 수 있게) */
function slim(s: unknown, depth = 0): unknown {
  if (Array.isArray(s)) return s.slice(0, 30).map((x) => slim(x, depth + 1));
  if (!s || typeof s !== "object") return typeof s === "string" ? s.slice(0, 200) : s;
  if (depth > 7) return {};
  return Object.fromEntries(Object.entries(s).filter(([k]) => !["$schema", "examples", "title", "additionalProperties"].includes(k) || (k === "title" && depth % 2 === 0 && depth > 0 && typeof (s as Record<string, unknown>)[k] === "object")).map(([k, v]) => [k, slim(v, depth + 1)]));
}
function resultText(r: { content?: { type: string; text?: string; uri?: string; name?: string; resource?: { uri?: string; text?: string } }[]; structuredContent?: unknown }) {
  const t = (r.content ?? []).map((c) => c.type === "text" ? c.text ?? "" : c.type === "resource_link" ? `${c.name ?? ""} ${c.uri ?? ""}` : c.type === "resource" ? c.resource?.text ?? c.resource?.uri ?? "" : `[${c.type}]`).join("\n").trim();
  return t || (r.structuredContent ? JSON.stringify(r.structuredContent) : "");
}

/** 로그인 시작: 그 회사의 로그인 주소를 돌려준다 (토큰이 이미 있으면 null) */
export async function startLogin(t: Target, state: string): Promise<string | null> {
  let next: string | null = null;
  delete t.secret.tokens; delete t.secret.discovery;
  try { await auth(oauth(t, state, (u) => { next = u; }), { serverUrl: t.config.url!, fetchFn: guardedFetch as typeof fetch }); }
  catch (e) {
    if (e instanceof HttpError) throw e;
    const m = String((e as Error).message ?? e);
    if (/regist|client.?id|not support|metadata|invalid_client|invalid_redirect/i.test(m) || (e as Error).name.includes("Registration")) throw new NeedClient(m);
    throw new HttpError(400, tx("로그인을 시작하지 못했어요: {0}", [m.slice(0, 160)]));
  }
  if (next && !/^https?:/.test(next)) throw new HttpError(400, "로그인 주소가 이상해서 멈췄어요.");
  return next;
}
/** 이 회사는 앱을 미리 등록해야 로그인할 수 있다 → 클라이언트 ID를 받아야 한다 */
export class NeedClient extends Error {}
export async function finishLogin(t: Target, q: URLSearchParams) {
  await auth(oauth(t), { serverUrl: t.config.url!, authorizationCode: q.get("code") ?? "", iss: q.get("iss") ?? undefined, fetchFn: guardedFetch as typeof fetch });
  delete t.secret.verifier;
}

// 로그인에서 돌아올 때 확인하는 표: 어느 프로젝트의 어느 플러그인인지 + 15분 + 서명
const sign = (s: string) => createHmac("sha256", process.env.APP_SECRET || "orchestra-dev-only-secret").update(`plugin:${s}`).digest("base64url");
export const makeState = (tenantId: string, id: string) => { const b = `${tenantId}.${id}.${Date.now().toString(36)}`; return `${b}.${sign(b)}`; };
export function readState(state: string): { tenantId: string; id: string } | null {
  const i = state.lastIndexOf("."), b = state.slice(0, i), got = Buffer.from(state.slice(i + 1)), want = Buffer.from(sign(b));
  if (i < 0 || got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [tenantId, id, at] = b.split(".");
  return Date.now() - parseInt(at, 36) < 15 * 60_000 ? { tenantId, id } : null;
}
export function plainPlugin(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (e instanceof HttpError) return m;
  if (needLogin(e)) return tx("로그인이 필요하거나 끝났어요. 다시 로그인해 주세요.");
  if (/ENOENT|not found: |spawn/i.test(m)) return tx("그 프로그램을 찾지 못했어요. 명령을 확인해 주세요.");
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|timed? ?out|abort/i.test(m)) return tx("연결할 수 없어요 (인터넷·주소 확인)");
  return m.replace(/\s+/g, " ").slice(0, 240);
}
