import "server-only";
/**
 * 외부 앱 연동 (간단 연결 방식) — 심사나 승인 없이 대표가 바로 연결할 수 있는 것만 쓴다.
 * - 슬랙: 채널의 '수신 웹후크' 주소 하나
 * - 메일: SMTP + 앱 비밀번호 (지메일·네이버·직접 입력)
 * - 카카오톡: 내 카카오 앱(REST 키)으로 로그인해 '나에게 보내기'
 * - 캘린더: 구독 주소(.ics) → calendar.ts
 * 비밀값은 APP_SECRET으로 잠가서 저장하고, 화면에는 끝 4자리만 보여 준다.
 * 팀이 '바깥으로' 보내는 일(고객에게 메일 등)은 결재가 난 뒤에만 한다. 대표 자신에게 오는 알림은 결재 없이 보낸다.
 */
import { createHmac } from "node:crypto";
import type { PoolClient } from "pg";
import { openKey, sealKey } from "./ai/providers";
import { tx } from "./i18n";
import { fillBlanks, mailDraft } from "./mail-text";

export type Kind = "slack" | "email" | "kakao";
export const KINDS: Kind[] = ["slack", "email", "kakao"];
export type SlackCfg = { url: string };
export type EmailCfg = { host: string; port: number; secure: boolean; user: string; pass: string; from_name?: string };
export type KakaoCfg = { rest_key: string; client_secret?: string; access_token?: string; refresh_token?: string; expires_at?: number; refresh_expires_at?: number };
type Row = { id: string; kind: Kind; label: string; config_sealed: string; notify_approvals: boolean; notify_done: boolean; last_error: string | null; last_sent_at: string | null };

export const MAIL_PRESETS = {
  gmail: { host: "smtp.gmail.com", port: 465, secure: true },
  naver: { host: "smtp.naver.com", port: 465, secure: true },
  outlook: { host: "smtp-mail.outlook.com", port: 587, secure: false },
} as const;

export const seal = (cfg: object) => sealKey(JSON.stringify(cfg));
export const unseal = <T>(s: string) => JSON.parse(openKey(s)) as T;
const last4 = (s: string) => `••••${s.slice(-4)}`;

/** 화면에 보낼 연결 목록 (비밀값 없이) */
export async function listIntegrations(db: PoolClient) {
  const rows = (await db.query<Row>(`SELECT * FROM integrations ORDER BY created_at`)).rows;
  return rows.map((r) => {
    let hint = "", ready = true;
    try {
      if (r.kind === "slack") hint = last4(unseal<SlackCfg>(r.config_sealed).url);
      if (r.kind === "email") hint = unseal<EmailCfg>(r.config_sealed).host;
      if (r.kind === "kakao") { const k = unseal<KakaoCfg>(r.config_sealed); hint = last4(k.rest_key); ready = !!k.refresh_token; }
    } catch { hint = "?"; ready = false; }
    return { kind: r.kind, label: r.label, hint, ready, notify_approvals: r.notify_approvals, notify_done: r.notify_done, last_error: r.last_error, last_sent_at: r.last_sent_at };
  });
}

// ───────── 바깥 주소 검사 ─────────
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd]|.*\.local$|.*\.internal$)/i;
const privateAllowed = () => process.env.ALLOW_PRIVATE_AI_URLS === "1" || process.env.NODE_ENV !== "production";
export function checkSlackUrl(u: string) {
  // 시험용: 서버 관리자가 ORCH_TEST_WEBHOOK_BASE(내 컴퓨터 주소만)를 정했을 때 가짜 웹후크를 허용
  const tb = process.env.ORCH_TEST_WEBHOOK_BASE;
  const testBase = tb && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(tb) ? tb : undefined;
  if (testBase && u.startsWith(testBase)) return;
  let url: URL;
  try { url = new URL(u); } catch { throw new Error(tx("슬랙 웹후크 주소가 아니에요. https://hooks.slack.com/ 으로 시작해요.")); }
  if (url.protocol !== "https:" || url.hostname !== "hooks.slack.com" || !url.pathname.startsWith("/services/"))
    throw new Error(tx("슬랙 웹후크 주소가 아니에요. https://hooks.slack.com/ 으로 시작해요."));
}
export function checkMailHost(h: string) {
  if (!/^[a-z0-9.-]{3,200}$/i.test(h) || (!privateAllowed() && PRIVATE_HOST.test(h))) throw new Error(tx("메일 서버 주소를 확인해 주세요. (예: smtp.gmail.com)"));
}
export const isEmail = (s: string) => /^[^\s@<>(),;:"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,}$/i.test(s);

// ───────── 글 바꾸기 ─────────
/** 마크다운 → 슬랙 글 (굵게·제목·링크 정도만) */
export function mdToSlack(md: string, max = 3500) {
  const t = md
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "<$2|$1>")
    .replace(/&/g, "&amp;").replace(/<(?!https?:)/g, "&lt;");
  return t.length > max ? `${t.slice(0, max)}\n…` : t;
}
/** 마크다운 → 메일 HTML (AI가 쓴 글 속 HTML 태그는 글자로 바꿔서 그대로 보이게) */
export async function mdToHtml(md: string) {
  const { marked } = await import("marked");
  const safe = md.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = await marked.parse(safe, { async: true });
  return `<!doctype html><html><body style="font-family:-apple-system,'Malgun Gothic',sans-serif;font-size:15px;line-height:1.6;color:#1b1f2a;max-width:720px">${body}</body></html>`;
}
export const plainText = (md: string) => md.replace(/^#{1,6}\s+/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/`/g, "");

// ───────── 보내기 ─────────
async function post(url: string, init: RequestInit, ms = 10000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...init, signal: ac.signal, redirect: "error" }); } finally { clearTimeout(t); }
}

export async function sendSlack(cfg: SlackCfg, text: string) {
  checkSlackUrl(cfg.url);
  const r = await post(cfg.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(tx("슬랙이 거절했어요 ({0}). 웹후크 주소가 지워졌거나 바뀌었는지 확인해 주세요.", [r.status]));
}

export async function sendEmail(cfg: EmailCfg, to: string[], subject: string, md: string) {
  checkMailHost(cfg.host);
  const list = to.filter(isEmail).slice(0, 20);
  if (!list.length) throw new Error(tx("받는 사람 메일 주소를 확인해 주세요."));
  const nm = await import("nodemailer");
  const t = nm.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: { user: cfg.user, pass: cfg.pass },
    // 587은 암호화로 바꾼 뒤에만 비밀번호를 보낸다 (내 컴퓨터 안의 메일 서버는 예외)
    requireTLS: !cfg.secure && !PRIVATE_HOST.test(cfg.host),
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 });
  const done: string[] = [];
  try {
    // 받는 사람끼리 서로의 주소가 보이지 않게 한 사람씩 따로 보낸다
    const html = await mdToHtml(md);
    for (const one of list) {
      await t.sendMail({ from: cfg.from_name ? { name: cfg.from_name, address: cfg.user } : cfg.user, to: one, subject: subject.slice(0, 200), text: plainText(md), html });
      done.push(one);
    }
  } catch (e) {
    const m = String((e as { code?: string; responseCode?: number; message?: string }).code ?? "");
    // 일부만 나갔으면 누구에게 갔는지 알려 준다 (다시 보낼 때 두 번 받지 않게)
    if (done.length) throw new Error(tx("{0}에게는 보냈고, {1}에게는 보내지 못했어요.", [done.join(", "), list.slice(done.length).join(", ")]));
    if (m === "EAUTH") throw new Error(tx("메일 로그인에 실패했어요. 일반 비밀번호가 아니라 '앱 비밀번호'를 넣어 주세요."));
    if (m === "ECONNECTION" || m === "ETIMEDOUT" || m === "ESOCKET" || m === "EDNS") throw new Error(tx("메일 서버에 닿지 못했어요. 서버 주소와 포트를 확인해 주세요."));
    throw new Error(tx("메일을 보내지 못했어요: {0}", [String((e as Error).message ?? e).slice(0, 160)]));
  } finally { t.close(); }
}

// 카카오: 토큰이 끝나 가면 새로 받는다
const KAUTH = "https://kauth.kakao.com", KAPI = "https://kapi.kakao.com";
export function kakaoAuthorizeUrl(cfg: KakaoCfg, redirect: string, state: string) {
  const q = new URLSearchParams({ client_id: cfg.rest_key, redirect_uri: redirect, response_type: "code", scope: "talk_message", state });
  return `${KAUTH}/oauth/authorize?${q}`;
}
export async function kakaoToken(cfg: KakaoCfg, form: Record<string, string>): Promise<KakaoCfg> {
  const body = new URLSearchParams({ client_id: cfg.rest_key, ...(cfg.client_secret ? { client_secret: cfg.client_secret } : {}), ...form });
  const r = await post(`${KAUTH}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" }, body });
  const j = await r.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number; error_description?: string; error_code?: string };
  if (!r.ok || !j.access_token) throw new Error(tx("카카오 연결에 실패했어요: {0}", [j.error_description ?? j.error_code ?? String(r.status)]));
  const now = Date.now();
  return { ...cfg, access_token: j.access_token, refresh_token: j.refresh_token ?? cfg.refresh_token,
    expires_at: now + (j.expires_in ?? 3600) * 1000, refresh_expires_at: j.refresh_token_expires_in ? now + j.refresh_token_expires_in * 1000 : cfg.refresh_expires_at };
}
export async function sendKakao(db: PoolClient, cfg: KakaoCfg, text: string, link?: string) {
  if (!cfg.refresh_token) throw new Error(tx("카카오 로그인을 아직 마치지 않았어요."));
  let c = cfg;
  if (!c.access_token || !c.expires_at || c.expires_at - Date.now() < 5 * 60_000) {
    c = await kakaoToken(c, { grant_type: "refresh_token", refresh_token: c.refresh_token! });
    await db.query(`UPDATE integrations SET config_sealed = $1 WHERE kind = 'kakao'`, [seal(c)]);
  }
  const tpl = { object_type: "text", text: text.slice(0, 200), link: link ? { web_url: link, mobile_web_url: link } : {}, button_title: link ? tx("열어 보기") : undefined };
  const r = await post(`${KAPI}/v2/api/talk/memo/default/send`, { method: "POST",
    headers: { authorization: `Bearer ${c.access_token}`, "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: new URLSearchParams({ template_object: JSON.stringify(tpl) }) });
  if (!r.ok) {
    const j = await r.json().catch(() => ({})) as { msg?: string; code?: number };
    throw new Error(j.code === -402 ? tx("카카오에서 '카카오톡 메시지 전송' 동의 항목을 켜 주세요.") : tx("카카오톡으로 보내지 못했어요: {0}", [j.msg ?? r.status]));
  }
}

// ───────── 상태 기록 ─────────
async function mark(db: PoolClient, kind: Kind, err: string | null) {
  await db.query(`UPDATE integrations SET last_error = $2, last_sent_at = CASE WHEN $2::text IS NULL THEN now() ELSE last_sent_at END WHERE kind = $1`, [kind, err?.slice(0, 300) ?? null]);
}
const appUrl = () => (process.env.APP_URL ?? "").replace(/\/+$/, "") || undefined;

/** 대표에게 알림 (결재 요청·일 끝남). 실패해도 일은 멈추지 않는다 */
export async function notifyOwner(db: PoolClient, event: "approval" | "done", title: string, md?: string, only?: Kind) {
  const rows = only ? (await db.query<Row>(`SELECT * FROM integrations WHERE kind = $1`, [only])).rows
    : (await db.query<Row>(`SELECT * FROM integrations WHERE ${event === "approval" ? "notify_approvals" : "notify_done"}`)).rows;
  const head = event === "approval" ? tx("[오케스트라] 결재할 일이 있어요: {0}", [title]) : tx("[오케스트라] 완료했어요: {0}", [title]);
  const link = appUrl() ? `${appUrl()}/office` : undefined;
  for (const r of rows) {
    try {
      if (r.kind === "slack") await sendSlack(unseal<SlackCfg>(r.config_sealed), `${head}${md ? `\n\n${mdToSlack(md, 1500)}` : ""}${link ? `\n${link}` : ""}`);
      if (r.kind === "kakao") await sendKakao(db, unseal<KakaoCfg>(r.config_sealed), head, link);
      if (r.kind === "email") { const c = unseal<EmailCfg>(r.config_sealed); await sendEmail(c, [c.user], head, `${md ?? head}${link ? `\n\n${link}` : ""}`); }
      await mark(db, r.kind, null);
    } catch (e) { await mark(db, r.kind, (e as Error).message); }
  }
}

export type SendChoice = { slack?: boolean; kakao?: boolean; email?: string[]; fill?: Record<string, string> };
/** 이미 아는 이름: 초안에 [우리 학교 이름]처럼 괄호로 적혀 있어도 빈칸으로 묻지 않는다 */
export const knownNames = async (db: PoolClient) => (await db.query<{ name: string }>(`SELECT name FROM tenants`)).rows.map((r) => r.name);
/** 결재가 난 '외부 발송'을 실제로 보낸다. 무엇을 어디로 보냈는지 한 줄씩 돌려준다 */
export async function deliver(db: PoolClient, choice: SendChoice, title: string, md: string): Promise<{ ok: string[]; fail: string[] }> {
  const rows = new Map((await db.query<Row>(`SELECT * FROM integrations`)).rows.map((r) => [r.kind, r]));
  const ok: string[] = [], fail: string[] = [], names = await knownNames(db);
  const run = async (kind: Kind, name: string, f: (r: Row) => Promise<void>) => {
    const r = rows.get(kind);
    if (!r) { fail.push(tx("{0}: 연결되어 있지 않아요", [name])); return; }
    try { await f(r); ok.push(name); await mark(db, kind, null); }
    catch (e) { fail.push(`${name}: ${(e as Error).message}`); await mark(db, kind, (e as Error).message); }
  };
  if (choice.slack) await run("slack", tx("슬랙"), (r) => sendSlack(unseal<SlackCfg>(r.config_sealed), `*${title}*\n\n${mdToSlack(md)}`));
  if (choice.kakao) await run("kakao", tx("카카오톡"), (r) => sendKakao(db, unseal<KakaoCfg>(r.config_sealed), `${title}\n\n${plainText(md)}`.slice(0, 200), appUrl() ? `${appUrl()}/office` : undefined));
  if (choice.email?.length) await run("email", tx("메일({0})", [choice.email.join(", ")]), (r) => sendEmail(unseal<EmailCfg>(r.config_sealed), choice.email!, fillBlanks(title, choice.fill), fillBlanks(mailDraft(md, title, names).body, choice.fill)));
  return { ok, fail };
}

// ───────── 카카오 로그인 state (회사 확인용 서명) ─────────
const key = () => process.env.APP_SECRET || "orchestra-dev-only-secret";
export const kakaoState = (tenantId: string) => { const n = Date.now().toString(36); return `${n}.${createHmac("sha256", key()).update(`kakao:${tenantId}:${n}`).digest("base64url").slice(0, 32)}`; };
export function kakaoStateOk(tenantId: string, state: string) {
  const [n, sig] = state.split(".");
  if (!n || !sig || Date.now() - parseInt(n, 36) > 15 * 60_000) return false;
  return createHmac("sha256", key()).update(`kakao:${tenantId}:${n}`).digest("base64url").slice(0, 32) === sig;
}
/** 바깥에서 이 앱에 들어오는 주소 (카카오 돌아오는 주소 만들 때) */
export function originOf(req: Request) {
  if (appUrl()) return appUrl()!;
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host;
  const proto = h.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}
