import "server-only";
import { ALL, match, searchBundled, type CatalogItem } from "./catalog-list";
import type { ModelTier } from "../models";
import { listModels, ProviderError, type TierModels } from "./providers";

/**
 * 어떤 AI든 바로 연결하기 (v2.2)
 * 요즘 AI 회사는 거의 모두 'OpenAI 호환' 주소를 준다. 그래서 주소와 키만 있으면 새 코드를 만들지 않고 바로 쓸 수 있다.
 *   1) 이름으로 찾기: 앱에 든 목록(catalog.json, 300곳 넘음) → 없으면 models.dev 의 최신 목록을 그때 받아 온다
 *   2) 주소만 알 때: 흔한 자리(/v1 등)를 차례로 두드려 모델 목록이 나오는 곳을 찾는다
 *   3) 키만 있을 때: 키 앞 글자로 어느 회사인지 짐작한다
 * 목록 출처: models.dev (MIT)
 */

let live: { at: number; items: CatalogItem[] } | null = null;
/** 최신 목록 (하루에 한 번). 인터넷이 안 되면 앱에 든 목록만 쓴다 */
async function liveList(): Promise<CatalogItem[]> {
  if (live && Date.now() - live.at < 86_400_000) return live.items;
  try {
    const r = await fetch(process.env.AI_CATALOG_URL || "https://models.dev/api.json", { signal: AbortSignal.timeout(12_000) });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as Record<string, { id: string; name: string; api?: string; doc?: string; npm?: string; models?: Record<string, { cost?: { input?: number; output?: number }; release_date?: string }> }>;
    const items = Object.values(j).filter((p) => p.api && /^https?:\/\/[^${}]+$/.test(p.api) && /openai/.test(p.npm ?? "openai")).map((p) => {
      const ms = Object.entries(p.models ?? {}).sort((a, b) => (b[1].release_date ?? "").localeCompare(a[1].release_date ?? ""));
      return { id: p.id, name: p.name, base: p.api!.replace(/\/+$/, ""), doc: p.doc ?? "", models: ms.slice(0, 12).map(([id]) => id), free: ms.filter(([, m]) => m.cost?.input === 0 && m.cost?.output === 0).slice(0, 6).map(([id]) => id) };
    });
    live = { at: Date.now(), items };
  } catch { live = { at: Date.now() - 86_000_000, items: [] }; } // 안 되면 몇 분 뒤 다시
  return live.items;
}

export async function searchCatalog(q: string, n = 12): Promise<{ items: CatalogItem[]; total: number }> {
  const here = searchBundled(q, n);
  return here.items.length ? here : { items: match(await liveList(), q).slice(0, n), total: here.total };
}
export const catalogById = async (id: string) => ALL.find((c) => c.id === id) ?? (await liveList()).find((c) => c.id === id) ?? null;

/** 주소를 대충 적어도 쓸 수 있는 자리를 찾는다. 모델 목록이 안 나오는 곳이면 적어 준 주소 그대로 */
export async function findBase(url: string, key: string): Promise<{ base: string; ids: string[]; error: ProviderError | null }> {
  const clean = url.replace(/\/(chat\/completions|completions|models|responses)\/?$/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  const root = new URL(clean).origin;
  const tries = [...new Set([clean, `${clean}/v1`, `${root}/v1`, `${root}/api/v1`, `${root}/openai/v1`, `${root}/compatible-mode/v1`])];
  let error: ProviderError | null = null;
  for (const base of tries) {
    try { const ids = await listModels("custom", key, base); if (ids.length) return { base, ids, error: null }; }
    catch (e) {
      if (e instanceof ProviderError && [401, 403].includes(e.status)) return { base, ids: [], error: e }; // 자리는 맞는데 키가 틀림
      if (e instanceof ProviderError) error = e;
      else if (base === clean) error = null;
    }
  }
  return { base: clean, ids: [], error };
}

// 모델 이름만 보고 난이도별로 나누기: 회사마다 이름이 달라도 큰 모델과 작은 모델을 가르는 말은 비슷하다
const NOT_CHAT = /embed|whisper|tts|audio|image|vision-only|dall|sora|video|guard|moderation|transcri|rerank|realtime|live|ocr|voice|speech|babbage|davinci|instruct-0914|computer-use|deep-research|healthcare|legal|safety/i;
const SMALL = /mini|nano|lite|flash|small|tiny|haiku|instant|fast|air\b|[^\d]([1-9]|1[0-4])b\b/i, BIG = /pro\b|max|large|ultra|opus|reason|thinking|\br1\b|heavy|astra|plus|[^\d](7\d|1\d\d|[2-9]\d\d)b\b/i, MADE = /cod(e|er|ex)|sonnet|build/i;
export function pickByName(ids: string[], known: string[] = []): TierModels {
  const chatty = ids.filter((i) => !NOT_CHAT.test(i));
  const pool = chatty.length ? chatty : ids;
  // 알려진 새 모델 순서가 있으면 그 순서로, 아니면 이름의 숫자가 큰 것(새것) 먼저
  const rank = (i: string) => { const k = known.indexOf(i); return k < 0 ? 999 : k; };
  const order = [...pool].sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, "en", { numeric: true }));
  const first = (...tests: ((i: string) => boolean)[]) => { for (const t of tests) { const h = order.filter(t); if (h.length) return h.slice(0, 2); } return order.slice(0, 1); };
  const small = (i: string) => SMALL.test(i), big = (i: string) => BIG.test(i) && !small(i);
  return { reasoning: first(big, (i) => !small(i)), coding: first((i) => MADE.test(i) && !small(i), (i) => !small(i) && !big(i), (i) => !small(i)), light: first(small, (i) => !big(i)) } satisfies Record<ModelTier, string[]>;
}
/** 내 컴퓨터에서 돌아가는 AI는 돈이 들지 않는다 */
export const isHome = (base: string) => /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1|[\w-]+\.local\b|host\.docker\.internal)/i.test(base);
