import raw from "./catalog.json";

/** 앱에 든 AI 목록과 이름 찾기 (화면과 체험판에서도 쓸 수 있게 비밀·인터넷이 없는 부분만) */
export type CatalogItem = { id: string; name: string; base: string; doc: string; models: string[]; free: string[] };
const BUNDLED = raw as CatalogItem[];
/** 처음 화면에 보여 줄, 직접 AI를 만들거나 널리 알려진 곳 */
const FEATURED = ["openai", "xai", "deepseek", "mistral", "moonshotai", "alibaba", "zai", "perplexity", "cohere", "upstage", "nvidia", "cerebras", "togetherai", "huggingface", "lmstudio"];
const LOCAL: CatalogItem[] = [{ id: "ollama", name: "Ollama", base: "http://localhost:11434/v1", doc: "https://ollama.com/download", models: [], free: [] }];
/** 다른 이름으로도 찾을 수 있게 */
const ALIAS: Record<string, string> = { 챗gpt: "openai", chatgpt: "openai", gpt: "openai", 오픈에이아이: "openai", 그록: "xai", grok: "xai", 딥시크: "deepseek", 미스트랄: "mistral", 큐원: "alibaba", qwen: "alibaba", 퀜: "alibaba",
  키미: "moonshotai", kimi: "moonshotai", 문샷: "moonshotai", glm: "zai", 퍼플렉시티: "perplexity", 솔라: "upstage", solar: "upstage", 업스테이지: "upstage", 엔비디아: "nvidia", 라마: "togetherai", llama: "togetherai", 허깅페이스: "huggingface", 올라마: "ollama", 미니맥스: "minimax", 코히어: "cohere" };

const norm = (s: string) => s.toLowerCase().replace(/[\s._-]+/g, "");
export function match(list: CatalogItem[], q: string) {
  const n = norm(q), alias = ALIAS[n];
  const score = (c: CatalogItem) => c.id === alias ? 5 : norm(c.id) === n || norm(c.name) === n ? 4 : norm(c.id).startsWith(n) || norm(c.name).startsWith(n) ? 3 : norm(c.id).includes(n) || norm(c.name).includes(n) ? 2 : c.models.some((m) => norm(m).includes(n)) ? 1 : 0;
  return list.map((c) => ({ c, s: score(c) + (FEATURED.includes(c.id) ? 0.5 : 0) })).filter((x) => x.s >= 1).sort((a, b) => b.s - a.s).map((x) => x.c);
}
export const ALL = [...LOCAL, ...BUNDLED];

/** 목록에서 찾기. 비우면 널리 쓰는 곳 */
export const searchBundled = (q: string, n = 12) => ({ items: q.trim() ? match(ALL, q).slice(0, n) : [...FEATURED, "ollama"].flatMap((id) => ALL.find((c) => c.id === id) ?? []), total: ALL.length });

/** 키 앞 글자로 회사 짐작하기 (확실한 것만) */
export function guessByKey(key: string): { provider: string } | { catalog: string } | null {
  const k = key.trim();
  if (/^sk-ant-/.test(k)) return { provider: "anthropic" };
  if (/^sk-or-/.test(k)) return { provider: "openrouter" };
  if (/^gsk_/.test(k)) return { provider: "groq" };
  if (/^(AIza|AQ\.)/.test(k)) return { provider: "gemini" };
  if (/^xai-/.test(k)) return { catalog: "xai" };
  if (/^nvapi-/.test(k)) return { catalog: "nvidia" };
  if (/^hf_/.test(k)) return { catalog: "huggingface" };
  if (/^csk-/.test(k)) return { catalog: "cerebras" };
  if (/^pplx-/.test(k)) return { catalog: "perplexity" };
  if (/^up_/.test(k)) return { catalog: "upstage" };
  if (/^sk-proj-/.test(k)) return { catalog: "openai" };
  return null;
}

