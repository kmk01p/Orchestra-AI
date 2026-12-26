/**
 * 무료 AI의 '한 번에 보낼 수 있는 양'과 '잠깐 쉬어야 하는 시간'을 기억하는 곳 + 큰 글을 조각내는 도구.
 * (비유: 엘리베이터마다 정원이 다르다. 정원을 넘으면 나눠 타고, 만원이면 다음 차를 기다린다)
 * 서버 메모리에만 둔다. 껐다 켜면 처음부터 다시 배운다.
 */
import type { ProviderError, Provider } from "./providers";

/** 글이 몇 토큰쯤인지 어림 (한글은 한 글자에 0.75, 나머지는 3.2글자에 1) */
export function estimate(s: string) {
  const ko = (s.match(/[\u3131-\uD7A3\u3040-\u30ff\u4e00-\u9fff]/g) ?? []).length;
  return Math.ceil(ko * 0.75 + (s.length - ko) / 3.2);
}

type Know = { limit?: number; factor: number; until: number; used: number };
const know = new Map<string, Know>();
const keyOf = (conn: string, model: string) => `${conn}|${model}`;
const get = (k: string) => { let v = know.get(k); if (!v) { v = { factor: 1, until: 0, used: 0 }; know.set(k, v); } return v; };

// Groq 무료는 1분에 8천 토큰까지라 한 번에 그보다 크게 보낼 수 없다 (실제 값은 오류가 알려 주면 바꾼다)
const DEFAULT_LIMIT: Partial<Record<Provider, number>> = { groq: 8000 };

/** 한 번에 보낼 수 있는 크기(어림 토큰). 모르면 무한 */
export function roomOf(conn: string, provider: Provider, model: string) {
  const k = get(keyOf(conn, model));
  const lim = k.limit ?? DEFAULT_LIMIT[provider];
  return lim ? Math.floor((lim * 0.95) / k.factor) : Infinity;
}
/** 처음부터 아는 한도 (내 컴퓨터 AI) */
export const knowLimit = (conn: string, model: string, limit: number) => { get(keyOf(conn, model)).limit ??= limit; };
/** '너무 커요' 오류에서 진짜 한도를 배운다 */
export function learn(conn: string, model: string, e: ProviderError, sent: number) {
  const k = get(keyOf(conn, model));
  const requested = Number(e.message.match(/Requested[:\s]+(\d+)/i)?.[1]) || 0;
  if (requested && sent) k.factor = Math.min(2.5, Math.max(k.factor, requested / sent));
  k.limit = e.limit ?? Math.max(1500, Math.floor(Math.min(k.limit ?? Infinity, sent) * 0.6));
}
export const rest = (conn: string, model: string, sec: number) => { get(keyOf(conn, model)).until = Date.now() + sec * 1000; };
export const waitOf = (conn: string, model: string) => Math.max(0, get(keyOf(conn, model)).until - Date.now());
export const touch = (conn: string, model: string) => { get(keyOf(conn, model)).used = Date.now(); };
export const lastUsed = (conn: string, model: string) => get(keyOf(conn, model)).used;

/** 앞에서부터 n토큰쯤만 남기기 */
export function headTokens(s: string, n: number) {
  const all = estimate(s);
  return all <= n ? s : s.slice(0, Math.floor((s.length * n) / all));
}

/** 줄 단위로 n토큰쯤씩 나누기. 표를 나누면 조각마다 머리글 줄을 다시 붙인다 */
export function chunk(text: string, n: number): string[] {
  const out: string[] = [];
  let cur = "", size = 0, header = "", inTable = false;
  const push = () => { if (cur.trim()) out.push(cur.trimEnd()); cur = ""; size = 0; };
  for (const raw of text.split("\n")) {
    const row = /^\s*\|.*\|\s*$/.test(raw) || (raw.match(/\t/g) ?? []).length >= 1;
    if (row && !inTable) header = raw;
    inTable = row;
    // 한 줄이 한 조각보다 길면 글자 수로 자른다
    const step = Math.max(200, Math.floor((raw.length * n) / Math.max(1, estimate(raw))));
    for (let i = 0; i === 0 || i < raw.length; i += step) {
      const line = raw.slice(i, i + step);
      const t = estimate(line) + 1;
      if (size + t > n && cur) {
        push();
        if (row && header && header !== raw && estimate(header) < n / 4) { cur = `${header}\n`; size = estimate(header); }
      }
      cur += `${line}\n`; size += t;
    }
  }
  push();
  return out;
}

/** 끊긴 글 뒤에 이어 쓴 글을 붙인다 (겹쳐 쓴 부분은 한 번만) */
export function joinCut(a: string, b: string) {
  const tail = a.trimEnd(), next = b.replace(/^\s*(?:```(?:markdown|md)\n)?/, "");
  for (let n = Math.min(400, tail.length, next.length); n >= 8; n--) if (tail.endsWith(next.slice(0, n))) return tail + next.slice(n);
  const fresh = /^(#{1,6} |\||[-*] |\d+\. |```)/.test(next);
  return fresh ? `${tail}\n${/^#/.test(next) ? "\n" : ""}${next}` : tail + (/[\s\n]$/.test(a) || /[.!?다요]$/.test(tail) ? " " : "") + next;
}
