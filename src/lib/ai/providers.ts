import { trDeep, tx } from "../i18n";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { ModelTier } from "../models";

/**
 * 무료 AI 연결 — 사용자가 직접 받은 '무료 API 키'로 일하기 (비영리·무료 구조)
 *
 * 제미나이 / Groq / OpenRouter 는 모두 'OpenAI 호환' 주소를 제공해서 같은 방식으로 부를 수 있다.
 * 모델 이름은 자주 바뀌므로 하드코딩하지 않고, 연결할 때 그 회사의 모델 목록을 받아
 * '좋아하는 이름 순서'로 골라 둔다. (없으면 목록의 첫 모델)
 */
export type Provider = "gemini" | "groq" | "openrouter" | "anthropic" | "custom";
export type TierModels = Record<ModelTier, string[]>;

export const PROVIDERS: Record<Provider, { name: string; base: string; free: boolean; keyUrl: string; keyLooksLike?: RegExp }> = trDeep({
  gemini: { name: "제미나이 (Google)", base: "https://generativelanguage.googleapis.com/v1beta/openai", free: true, keyUrl: "https://aistudio.google.com/apikey", keyLooksLike: /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,})$/ },
  groq: { name: "Groq", base: "https://api.groq.com/openai/v1", free: true, keyUrl: "https://console.groq.com/keys", keyLooksLike: /^gsk_[0-9A-Za-z]{20,}$/ },
  openrouter: { name: "OpenRouter (무료 모델)", base: "https://openrouter.ai/api/v1", free: true, keyUrl: "https://openrouter.ai/keys", keyLooksLike: /^sk-or-[0-9A-Za-z_-]{20,}$/ },
  anthropic: { name: "클로드 (유료 키)", base: "https://api.anthropic.com", free: false, keyUrl: "https://console.anthropic.com/settings/keys", keyLooksLike: /^sk-ant-[0-9A-Za-z_-]{20,}$/ },
  custom: { name: "직접 입력 (OpenAI 호환)", base: "", free: true, keyUrl: "" },
});

// 난이도별로 '먼저 써 볼 모델 이름' 선호 순서 (정규식). 앞에서부터 목록에 있는 것을 고른다.
const PREFER: Record<Exclude<Provider, "anthropic" | "custom">, Record<ModelTier, RegExp[]>> = {
  gemini: {
    reasoning: [/gemini-[\d.]+-pro(?!.*(preview|exp|tts|image|vision))/, /gemini-[\d.]+-flash(?!-lite)(?!.*(preview|exp|tts|image|live))/],
    coding: [/gemini-[\d.]+-flash(?!-lite)(?!.*(preview|exp|tts|image|live))/, /gemini-[\d.]+-flash/],
    light: [/gemini-[\d.]+-flash-lite(?!.*(preview|exp))/, /gemini-[\d.]+-flash(?!.*(tts|image|live))/],
  },
  groq: {
    reasoning: [/gpt-oss-120b/, /llama-3\.3-70b/, /qwen.*32b/, /70b/],
    coding: [/gpt-oss-120b/, /qwen.*coder|qwen.*32b/, /llama-3\.3-70b/],
    light: [/llama-3\.1-8b-instant/, /gpt-oss-20b/, /8b/],
  },
  openrouter: {
    reasoning: [/deepseek.*(r1|v3).*:free$/, /qwen3.*:free$/, /gpt-oss-120b:free$/, /llama-3\.3-70b.*:free$/, /:free$/],
    coding: [/qwen.*coder.*:free$/, /deepseek.*:free$/, /gpt-oss.*:free$/, /:free$/],
    light: [/gemma.*:free$/, /llama-3\.2.*:free$/, /mistral.*:free$/, /:free$/],
  },
};
const SKIP = /embed|whisper|tts|audio|image|vision|guard|moderation|transcri|imagen|veo|aqa|learnlm/i;

/** 받은 모델 목록에서 난이도별 후보(최대 2개씩)를 고른다 */
export function pickModels(provider: Provider, ids: string[]): TierModels {
  const clean = ids.map((i) => i.replace(/^models\//, "")).filter((i) => !SKIP.test(i));
  if (provider === "custom" || provider === "anthropic" || !clean.length) {
    const first = clean.slice(0, 1);
    return { reasoning: first, coding: first, light: first };
  }
  const pool = provider === "openrouter" ? clean.filter((i) => i.endsWith(":free")) : clean;
  const out = {} as TierModels;
  for (const tier of ["reasoning", "coding", "light"] as ModelTier[]) {
    const picks: string[] = [];
    for (const re of PREFER[provider][tier]) {
      const hit = pool.filter((i) => re.test(i)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0]; // 숫자가 큰(최신) 것 먼저
      if (hit && !picks.includes(hit)) picks.push(hit);
      if (picks.length >= 2) break;
    }
    out[tier] = picks.length ? picks : pool.slice(0, 1);
  }
  return out;
}

// ───────── 키 잠금 (AES-256-GCM) ─────────
function secret() {
  const s = process.env.APP_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("APP_SECRET 환경 변수를 정해 주세요 (AI 키를 잠그는 데 써요).");
  return createHash("sha256").update(s || "orchestra-dev-only-secret").digest();
}
export function sealKey(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", secret(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
export function openKey(sealed: string) {
  const [iv, tag, data] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  const d = createDecipheriv("aes-256-gcm", secret(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}
export const hint = (key: string) => `••••${key.slice(-4)}`;

// ───────── OpenAI 호환 호출 ─────────
export class ProviderError extends Error {
  constructor(public status: number, msg: string, public retryable: boolean) { super(msg); }
}
const baseOf = (p: Provider, custom?: string | null) => (p === "custom" ? (custom ?? "").replace(/\/+$/, "") : PROVIDERS[p].base);
/**
 * 키를 보내는 머리글.
 * 구글은 2026년부터 새 키('AQ.'로 시작)를 줘요. 이 키는 OpenAI 호환 주소에서 Bearer로 보내면 거절되는 경우가 있어서,
 * 제미나이는 Bearer와 구글 전용 머리글(x-goog-api-key) 중 통하는 쪽을 찾아 기억해 둬요. 한 번에 하나만 보내요 (둘 다 보내면 400).
 */
type GAuth = "bearer" | "goog";
const gAuth = new Map<string, GAuth>(); // 키 끝 12자 → 통한 방식 (키 전체는 기억하지 않아요)
const gTag = (key: string) => key.slice(-12);
const gFirst = (key: string): GAuth => gAuth.get(gTag(key)) ?? (key.startsWith("AQ.") ? "goog" : "bearer");
const authOf = (mode: GAuth, key: string): Record<string, string> => (mode === "goog" ? { "x-goog-api-key": key } : { authorization: `Bearer ${key}` });
export const authHeader = (p: Provider, key: string): Record<string, string> =>
  !key ? {} : p === "gemini" ? authOf(gFirst(key), key) : { authorization: `Bearer ${key}` };

/** 머리글을 붙여 부르기. 제미나이가 인증 문제(400·401·403·404)로 거절하면 다른 방식으로 한 번 더 */
export async function providerFetch(p: Provider, key: string, url: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
  const go = (auth: Record<string, string>) => fetch(url, { ...init, headers: { ...(init.headers ?? {}), ...auth } });
  if (p !== "gemini" || !key) return go(authHeader(p, key));
  const first = gFirst(key);
  const r = await go(authOf(first, key));
  if (r.ok || ![400, 401, 403, 404].includes(r.status)) { if (r.ok) gAuth.set(gTag(key), first); return r; }
  const other: GAuth = first === "goog" ? "bearer" : "goog";
  const r2 = await go(authOf(other, key));
  if (r2.ok) { gAuth.set(gTag(key), other); return r2; }
  return r.status === 404 ? r2 : r; // 404는 '키를 못 알아봄'일 때도 나와서, 더 알려 주는 쪽 답을 돌려줘요
}
const headers = (p: Provider) => ({
  "content-type": "application/json",
  ...(p === "openrouter" ? { "HTTP-Referer": "https://github.com/orchestra-ai-office", "X-Title": "Orchestra" } : {}),
});

/** 키가 맞는지 확인하고 모델 목록을 받아 온다 (연결 확인 버튼) */
export async function listModels(p: Provider, key: string, customBase?: string | null): Promise<string[]> {
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } });
    if (!r.ok) throw new ProviderError(r.status, tx("키를 확인하지 못했어요 ({0})", [r.status]), false);
    return ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
  }
  const r = await providerFetch(p, key, `${baseOf(p, customBase)}/models`, { headers: headers(p), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new ProviderError(r.status, [400, 401, 403].includes(r.status) ? tx("키가 맞지 않아요. 다시 복사해 붙여 넣어 주세요.") : tx("연결하지 못했어요 ({0})", [r.status]), false);
  const j = await r.json();
  return (j.data ?? j.models ?? []).map((m: { id?: string; name?: string }) => m.id ?? m.name ?? "").filter(Boolean);
}

export type Chat = { role: "system" | "user" | "assistant"; content: string };
/** 한 번 부르기. 한도 초과(429)·서버 오류(5xx)는 retryable=true → 다음 AI로 넘어간다 */
export async function chat(p: Provider, key: string, model: string, messages: Chat[], maxTokens: number, opts: { json?: boolean; customBase?: string | null } = {}) {
  const send = (json: boolean) => providerFetch(p, key, `${baseOf(p, opts.customBase)}/chat/completions`, {
    method: "POST", headers: headers(p), signal: AbortSignal.timeout(120000),
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  let r = await send(!!opts.json && p !== "custom");
  if (r.status === 400 && opts.json && p !== "custom") r = await send(false); // JSON 모드를 모르는 모델이면 그냥 부르고 글에서 꺼낸다
  if (!r.ok) {
    const body = (await r.text()).slice(0, 200);
    throw new ProviderError(r.status, `${PROVIDERS[p].name} ${model}: ${r.status} ${body}`, r.status === 429 || r.status >= 500 || r.status === 404 || r.status === 400);
  }
  const j = await r.json();
  const text: string = j.choices?.[0]?.message?.content ?? "";
  return {
    text, finish: j.choices?.[0]?.finish_reason as string | undefined,
    usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 },
  };
}

/** AI가 준 글에서 JSON 덩어리만 꺼낸다 (```json 감싸기, 앞뒤 설명 등 제거) */
export function extractJSON(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  const start = t.search(/[{[]/);
  if (start < 0) throw new Error("JSON이 없어요");
  const open = t[start], close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error("JSON이 끝나지 않았어요");
}
