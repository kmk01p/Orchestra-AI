import "server-only";
/**
 * 웹 화면에 넣을 진짜 사진 (v2.2.3)
 * Openverse(워드프레스 재단의 공개 사진 검색, 가입 없음)에서 CC0 사진만 찾는다: 출처를 적지 않아도 되고 장사에도 쓸 수 있다.
 * 미리보기 칸이 허락한 주소(PHOTO_HOSTS)의 사진만 쓴다.
 */
import { PHOTO_HOSTS } from "./photo-hosts";

export type Photo = { url: string; page: string; use: string; w: number; h: number };
export type PhotoAsk = { q: string; use: string; shape: "wide" | "tall" | "square" };
const API = () => (process.env.ORCH_PHOTO_API ?? "https://api.openverse.org/v1/images/").replace(/\/?$/, "/");
const UA = "OrchestraApp/2.2 (photo search)";

export class PhotoLimit extends Error {}
// StockSnap: 사진가가 올린 광고 같은 사진만 모인 곳. 다른 곳(Flickr 등)은 개인 사진이 많이 섞인다
const SOURCES = "stocksnap";
// 가입 없이 쓰는 하루 한도가 작다: 한 번 만들 때 다섯 번까지만 묻고, 찾은 것은 저장해 두고 다시 쓴다
const CALLS = 5;
// 옛 그림·그림 파일·노출이 있는 사진은 쇼핑몰에 쓸 수 없다
const BAD = /\b(naked|nude|topless|sheer|lingerie|erotic|clip ?art|vector|illustration|silhouette|png|psd|mockup|drawing|painting|engraving|vintage|antique|sticker|icon|cartoon|collage|poster|logo)\b/i;

type Raw = { url?: string; title?: string; foreign_landing_url?: string; width?: number; height?: number; source?: string; license?: string; mature?: boolean; tags?: { name?: string }[] };
const cacheFile = () => (process.env.ORCH_DATA_DIR && !process.env.ORCH_PHOTO_API ? `${process.env.ORCH_DATA_DIR}/photo-cache.json` : "");
let cache: Record<string, Raw[]> | null = null;
async function cached(q: string, get: () => Promise<Raw[]>): Promise<Raw[]> {
  const f = cacheFile(), fs = process.getBuiltinModule("node:fs/promises");
  cache ??= f ? await fs.readFile(f, "utf8").then((t) => JSON.parse(t), () => ({})) : {};
  if (cache![q]) return cache![q];
  const got = (await get()).map(({ url, title, foreign_landing_url, width, height, source, license, mature }) => ({ url, title, foreign_landing_url, width, height, source, license, mature }));
  if (got.length) { cache![q] = got; if (f) await fs.writeFile(f, JSON.stringify(cache)).catch(() => {}); }
  return got;
}

async function find(a: PhotoAsk, left: { n: number }): Promise<Photo[]> {
  const ask = (text: string) => cached(text.toLowerCase().trim(), async () => {
    if (left.n-- <= 0) return [];
    const q = new URLSearchParams({ q: text.slice(0, 100), license: "cc0", source: SOURCES, page_size: "20", mature: "false" });
    const r = await fetch(`${API()}?${q}`, { signal: AbortSignal.timeout(12000), headers: { "user-agent": UA, accept: "application/json" } });
    if (r.status === 429) throw new PhotoLimit("429");
    if (!r.ok) throw new Error(String(r.status));
    return ((await r.json()) as { results?: Raw[] }).results?.filter((x) => !BAD.test(`${x.title ?? ""} ${(x.tags ?? []).map((t) => t.name).join(" ")}`)) ?? [];
  });
  const origin = (u: string) => { try { return new URL(u).origin; } catch { return ""; } };
  const good = (x: Raw) => !!x.url && !x.mature && x.license === "cc0" && (x.width ?? 1000) >= 700 && PHOTO_HOSTS.includes(origin(x.url));
  let got = (await ask(a.q)).filter(good);
  const last = a.q.trim().split(/\s+/).at(-1)!;
  // 길고 자세한 말로는 없는 사진이 많다: 마지막 낱말(대개 물건 이름)로 한 번만 더
  if (got.length < 2 && last !== a.q.trim()) got = [...got, ...(await ask(last)).filter(good)];
  // 부탁한 모양(가로·세로)에 가까운 사진부터
  const want = { wide: 1.6, square: 1, tall: 0.75 }[a.shape], off = (x: Raw) => Math.abs(Math.log((x.width || 1) / (x.height || 1) / want));
  return got.map((x, i) => ({ x, s: i * 0.05 + off(x) })).sort((p, q) => p.s - q.s)
    .map(({ x }) => ({ url: x.url!, page: x.foreign_landing_url ?? "", use: a.use, w: x.width ?? 0, h: x.height ?? 0 }));
}
// 검사용 주소(ORCH_PHOTO_API)를 쓰면 진짜 사진인지는 확인하지 않는다
const alive = async (u: string) => !!process.env.ORCH_PHOTO_API || fetch(u, { method: "HEAD", signal: AbortSignal.timeout(6000), headers: { "user-agent": UA } }).then((r) => r.ok && /^image\//.test(r.headers.get("content-type") ?? "image/"), () => false);

/** 부탁마다 each장씩 (같은 사진은 한 번만). 찾지 못하면 빈 배열, 하루 한도에 걸리면 limited */
export async function findPhotos(asks: PhotoAsk[], each = 4): Promise<{ photos: Photo[]; limited: boolean }> {
  const out: Photo[] = [];
  const left = { n: CALLS };
  let limited = false;
  for (const a of asks.slice(0, 4)) {
    let got: Photo[];
    try { got = await find(a, left); } catch (e) { if (e instanceof PhotoLimit) { limited = true; break; } continue; } // 한도에 걸리면 더 묻지 않는다
    const fresh = got.filter((p) => !out.some((o) => o.url === p.url)).slice(0, each * 2);
    const ok = await Promise.all(fresh.map((p) => alive(p.url)));
    out.push(...fresh.filter((_, i) => ok[i]).slice(0, each));
  }
  return { photos: out, limited };
}
