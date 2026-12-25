import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";
import { builtinDict, setLangResolver } from "./i18n";
import { defaultLang } from "./mode";

/**
 * 서버 쪽 언어: 요청이나 엔진 작업 하나가 도는 동안 '그 회사의 언어'를 기억해 둔다.
 * 그래서 엔진이 남기는 알림(tx("…"))이 회사 언어로 저장되고, AI에게도 그 언어로 쓰라고 알려 준다.
 */
type Dict = Record<string, string>;
type Ctx = { code: string; dict: Dict | null };
const als = new AsyncLocalStorage<Ctx>();
setLangResolver(() => als.getStore() ?? { code: defaultLang(), dict: null });

const cache = new Map<string, { at: number; ctx: Ctx }>();
export const clearLangCache = (tenantId: string) => { cache.delete(tenantId); };

export async function loadLang(db: PoolClient, tenantId: string): Promise<Ctx> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < 30_000) return hit.ctx;
  let ctx: Ctx = { code: defaultLang(), dict: null };
  try {
    const code = (await db.query<{ language: string }>(`SELECT language FROM tenants WHERE id = $1`, [tenantId])).rows[0]?.language ?? defaultLang();
    let dict: Dict | null = code === "ko" ? null : builtinDict(code);
    if (!dict && code !== "ko") dict = (await db.query<{ dict: Dict }>(`SELECT dict FROM ui_translations WHERE tenant_id = $1 AND lang = $2`, [tenantId, code])).rows[0]?.dict ?? {};
    ctx = { code, dict };
  } catch { /* 언어 칸을 못 읽으면 기본 언어 */ }
  cache.set(tenantId, { at: Date.now(), ctx });
  return ctx;
}

/** 이 회사의 언어로 fn 실행 */
export async function inLang<T>(db: PoolClient, tenantId: string, fn: () => Promise<T>): Promise<T> {
  const ctx = await loadLang(db, tenantId);
  return als.run(ctx, fn);
}
export const currentLang = () => als.getStore()?.code ?? defaultLang();

/** 잠깐 다른 언어로 실행 (예: 화면 사전을 그 언어로 번역할 때 AI 지시도 그 언어로) */
export function runInLang<T>(code: string, fn: () => Promise<T>): Promise<T> {
  return als.run({ code, dict: null }, fn);
}
