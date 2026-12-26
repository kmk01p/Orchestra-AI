import { trDeep, tx } from "../i18n";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { ModelTier } from "../models";

/**
 * 무료 AI 연결 — 사용자가 직접 받은 '무료 API 키'로 일하기 (비영리·무료 구조)
 *
 * Groq / OpenRouter / 직접 입력은 'OpenAI 호환' 주소로, 제미나이는 구글 기본 주소로 부른다.
 * 모델 이름은 자주 바뀌므로 하드코딩하지 않고, 연결할 때 그 회사의 모델 목록을 받아
 * '좋아하는 이름 순서'로 골라 둔다. (없으면 목록의 첫 모델)
 */
export type Provider = "gemini" | "groq" | "openrouter" | "anthropic" | "custom" | "local";
export type TierModels = Record<ModelTier, string[]>;

export const PROVIDERS: Record<Provider, { name: string; base: string; free: boolean; keyUrl: string; keyLooksLike?: RegExp }> = trDeep({
  gemini: { name: "제미나이 (Google)", base: "https://generativelanguage.googleapis.com/v1beta", free: true, keyUrl: "https://aistudio.google.com/apikey", keyLooksLike: /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,})$/ },
  groq: { name: "Groq", base: "https://api.groq.com/openai/v1", free: true, keyUrl: "https://console.groq.com/keys", keyLooksLike: /^gsk_[0-9A-Za-z]{20,}$/ },
  openrouter: { name: "OpenRouter (무료 모델)", base: "https://openrouter.ai/api/v1", free: true, keyUrl: "https://openrouter.ai/keys", keyLooksLike: /^sk-or-[0-9A-Za-z_-]{20,}$/ },
  anthropic: { name: "클로드 (유료 키)", base: "https://api.anthropic.com", free: false, keyUrl: "https://console.anthropic.com/settings/keys", keyLooksLike: /^sk-ant-[0-9A-Za-z_-]{20,}$/ },
  custom: { name: "직접 연결", base: "", free: true, keyUrl: "" },
  local: { name: "내 컴퓨터", base: "", free: true, keyUrl: "" }, // 실행파일 안에서 도는 AI (ai/local.ts)
});

// 난이도별로 '먼저 써 볼 모델 이름' 선호 순서 (정규식). 앞에서부터 목록에 있는 것을 고른다.
const PREFER: Record<Exclude<Provider, "anthropic" | "custom" | "local">, Record<ModelTier, RegExp[]>> = {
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
  if (provider === "custom" || provider === "local" || provider === "anthropic" || !clean.length) {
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

// ───────── 호출 ─────────
/** tooLarge: 한 번에 보낸 글이 그 모델의 한도보다 큼 · limit: 알려 준 한도(토큰) · retryAfter: 다시 써도 되는 때까지(초) */
export class ProviderError extends Error {
  tooLarge: boolean; limit: number | null; retryAfter: number | null;
  constructor(public status: number, msg: string, public retryable: boolean, info: { tooLarge?: boolean; limit?: number | null; retryAfter?: number | null } = {}) {
    super(msg);
    this.tooLarge = !!info.tooLarge; this.limit = info.limit ?? null; this.retryAfter = info.retryAfter ?? null;
  }
}
// 검사할 때 가짜 주소로 바꿀 수 있게 (평소에는 비워 둔다)
const baseOf = (p: Provider, custom?: string | null) => (p === "custom" ? (custom ?? "").replace(/\/+$/, "")
  : (p === "gemini" && process.env.GEMINI_BASE_URL) || (p === "groq" && process.env.GROQ_BASE_URL) || PROVIDERS[p].base);
const headers = (p: Provider, key: string): Record<string, string> => ({
  "content-type": "application/json",
  // 제미나이는 구글 기본 주소 + 구글 전용 머리글. 새 키('AQ.')와 옛 키('AIza') 모두 이 방식이 공식이다.
  // (OpenAI 호환 주소는 Authorization만 받는데, 새 키를 거절하는 일이 있어 쓰지 않는다)
  ...(!key ? {} : p === "gemini" ? { "x-goog-api-key": key } : { authorization: `Bearer ${key}` }),
  ...(p === "openrouter" ? { "HTTP-Referer": "https://github.com/orchestra-ai-office", "X-Title": "Orchestra" } : {}),
});

const TOO_LARGE = /too large|context.?length|maximum context|reduce the length|prompt is too long|exceeds the (maximum|limit)|input token count/i;
function secondsIn(s: string): number | null {
  const a = s.match(/try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i);
  if (a && (a[1] || a[2] || a[3])) return Number(a[1] ?? 0) * 3600 + Number(a[2] ?? 0) * 60 + Number(a[3] ?? 0);
  const b = s.match(/"retryDelay":\s*"([\d.]+)s"/);
  return b ? Number(b[1]) : null;
}
/** AI 회사가 돌려준 오류를 읽어 '너무 큼 · 잠깐 한도 · 키 문제'를 구분한다 */
export function readError(p: Provider, model: string, status: number, body: string, retryHeader: string | null = null): ProviderError {
  const tooLarge = status === 413 || (status === 400 && TOO_LARGE.test(body));
  const lim = tooLarge ? body.match(/Limit[:\s]+(\d{3,})/i)?.[1] ?? body.match(/(?:maximum context length (?:is|of)|limit (?:is|of))\s*(\d{3,})/i)?.[1] : null;
  const wait = status === 429 ? (Number(retryHeader) || secondsIn(body)) : null;
  // 하루 한도를 다 썼거나 이 키로는 무료로 못 쓰는 모델이면 한 시간 쉬게 한다
  const daily = status === 429 && /per day|PerDay|\(TPD\)|\(RPD\)|limit: 0\b/i.test(body);
  return new ProviderError(status, `${PROVIDERS[p].name} ${model}: ${status} ${body.replace(/\s+/g, " ").slice(0, 200)}`,
    status === 429 || status >= 500 || status === 404 || status === 400,
    { tooLarge, limit: lim ? Number(lim) : null, retryAfter: status === 429 ? (daily ? Math.max(3600, wait ?? 0) : wait ?? 60) : null });
}
const badKey = (status: number, body: string) => [401, 403].includes(status) || (status === 400 && /api.?key|auth/i.test(body));

/** 키가 맞는지 확인하고 모델 목록을 받아 온다 (연결 확인 버튼) */
export async function listModels(p: Provider, key: string, customBase?: string | null): Promise<string[]> {
  if (p === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } });
    if (!r.ok) throw new ProviderError(r.status, tx("키를 확인하지 못했어요 ({0})", [r.status]), false);
    return ((await r.json()).data ?? []).map((m: { id: string }) => m.id);
  }
  const r = await fetch(`${baseOf(p, customBase)}/models${p === "gemini" ? "?pageSize=1000" : ""}`, { headers: headers(p, key), signal: AbortSignal.timeout(15000) });
  if (!r.ok) {
    const b = await r.text().catch(() => "");
    throw new ProviderError(r.status, badKey(r.status, b) ? tx("키가 맞지 않아요. 다시 복사해 붙여 넣어 주세요.") : tx("연결하지 못했어요 ({0})", [r.status]), false);
  }
  const j = await r.json();
  return ((j.data ?? j.models ?? []) as { id?: string; name?: string; supportedGenerationMethods?: string[] }[])
    .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => (m.id ?? m.name ?? "").replace(/^models\//, "")).filter(Boolean);
}

export type Chat = { role: "system" | "user" | "assistant"; content: string };
type Answer = { text: string; finish: string | undefined; usage: { input_tokens: number; output_tokens: number } };

/** 제미나이: 구글 기본 주소(generateContent)로 부른다 */
async function geminiChat(key: string, model: string, messages: Chat[], maxTokens: number, json: boolean): Promise<Answer> {
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "assistant" ? "model" as const : "user" as const;
    const last = contents[contents.length - 1];
    if (last?.role === role) last.parts.push({ text: m.content }); else contents.push({ role, parts: [{ text: m.content }] });
  }
  if (contents[0]?.role !== "user") contents.unshift({ role: "user", parts: [{ text: "시작" }] });
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const r = await fetch(`${baseOf("gemini")}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: headers("gemini", key), signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      // 생각하는 데 쓰는 토큰도 이 한도에 들어가서 넉넉히 준다
      generationConfig: { maxOutputTokens: maxTokens + 4096, ...(json ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  if (!r.ok) throw readError("gemini", model, r.status, await r.text(), r.headers.get("retry-after"));
  const j = await r.json();
  const c = j.candidates?.[0];
  const text = ((c?.content?.parts ?? []) as { text?: string; thought?: boolean }[]).filter((x) => !x.thought).map((x) => x.text ?? "").join("");
  if (!text && (j.promptFeedback?.blockReason || /SAFETY|PROHIBITED|RECITATION/.test(c?.finishReason ?? "")))
    throw new ProviderError(400, tx("제미나이가 이 내용에는 답하지 않았어요 ({0})", [j.promptFeedback?.blockReason ?? c.finishReason]), true);
  const u = j.usageMetadata ?? {};
  return { text, finish: c?.finishReason === "MAX_TOKENS" ? "length" : "stop",
    usage: { input_tokens: u.promptTokenCount ?? 0, output_tokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) } };
}

/** 새 모델은 max_tokens 대신 다른 이름을 쓴다. 한 번 배우면 그 모델은 계속 그 이름으로 부른다 */
const newLimitName = new Set<string>();

/** 한 번 부르기. 오류는 ProviderError (너무 큼·한도·키 문제 구분) */
export async function chat(p: Provider, key: string, model: string, messages: Chat[], maxTokens: number, opts: { json?: boolean; customBase?: string | null } = {}): Promise<Answer> {
  if (p === "gemini") return geminiChat(key, model, messages, maxTokens, !!opts.json);
  const send = (json: boolean) => fetch(`${baseOf(p, opts.customBase)}/chat/completions`, {
    method: "POST", headers: headers(p, key), signal: AbortSignal.timeout(120000),
    body: JSON.stringify({ model, messages, ...(newLimitName.has(`${opts.customBase}|${model}`) ? { max_completion_tokens: maxTokens + 2048 } : { max_tokens: maxTokens }),
      // gpt-oss는 생각에 토큰을 다 써 버려 빈 답을 줄 때가 있어서 생각을 짧게
      ...(p === "groq" && /gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
      ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  let r = await send(!!opts.json && p !== "custom");
  let body = r.ok ? "" : await r.text();
  if (r.status === 400 && p === "custom" && /max_completion_tokens/.test(body)) {
    newLimitName.add(`${opts.customBase}|${model}`);
    r = await send(false);
    body = r.ok ? "" : await r.text();
  }
  if (r.status === 400 && opts.json && p !== "custom" && !TOO_LARGE.test(body)) { // JSON 모드를 모르는 모델이면 그냥 부르고 글에서 꺼낸다
    r = await send(false);
    body = r.ok ? "" : await r.text();
  }
  if (!r.ok) throw readError(p, model, r.status, body, r.headers.get("retry-after"));
  const j = await r.json();
  const text: string = j.choices?.[0]?.message?.content ?? "";
  return {
    text, finish: j.choices?.[0]?.finish_reason as string | undefined,
    usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 },
  };
}

/** 글 → 숫자 묶음 (회사 기억의 의미 검색) */
export async function embedding(p: Provider, key: string, customBase: string | null, model: string, text: string, dim: number): Promise<number[]> {
  const g = p === "gemini";
  const r = await fetch(g ? `${baseOf(p)}/models/${model}:embedContent` : `${baseOf(p, customBase)}/embeddings`, {
    method: "POST", signal: AbortSignal.timeout(15000), headers: headers(p, key),
    body: JSON.stringify(g ? { content: { parts: [{ text }] }, outputDimensionality: dim } : { model, input: text, dimensions: dim }),
  });
  if (!r.ok) throw new Error(String(r.status));
  const j = await r.json();
  return (g ? j.embedding?.values : j.data?.[0]?.embedding) ?? [];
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
