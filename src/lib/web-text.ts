// 웹 검색에 쓰는 순수 함수들 (서버·체험판 함께 씀): 주소 검사, HTML → 글, 검색이 필요한 일인지, 출처 달기

/** 회사 안쪽·내 컴퓨터 주소인지 (바깥 사이트만 읽게 막는 데 씀) */
export function privateIp(ip: string): boolean {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const m4 = a.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m4) {
    const [x, y] = [Number(m4[1]), Number(m4[2])];
    return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254)
      || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 198 && (y === 18 || y === 19)) || (x === 192 && y === 0);
  }
  if (a.includes(":")) return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("::ffff:");
  return false;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", copy: "©" };
export const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
  if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; }
  return ENT[e.toLowerCase()] ?? all;
});

/** 웹 페이지 HTML → 읽을 글 (메뉴·스크립트는 빼고 본문 위주) */
export function htmlToText(html: string, max = 20000): { title: string; text: string } {
  const title = decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim()).slice(0, 200);
  let h = html.replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head|form|button|select)\b[\s\S]*?<\/\1>/gi, " ");
  const main = h.match(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
  if (main && main.replace(/<[^>]+>/g, "").trim().length > 400) h = main;
  else h = h.replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, " ");
  const text = decodeEntities(h
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(p|div|section|li|tr|h[1-6]|table|ul|ol|blockquote|pre|dd|dt)\b[^>]*>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t\f\v\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { title, text: text.slice(0, max) };
}

/** 글 속 웹 주소 (최대 n개) */
export function urlsIn(s: string, n = 3) {
  const out: string[] = [];
  for (const m of s.matchAll(/https?:\/\/[^\s<>"'`)\]}]+/g)) {
    const u = m[0].replace(/[.,;:!?]+$/, "");
    if (!out.includes(u)) out.push(u);
    if (out.length >= n) break;
  }
  return out;
}

// 인터넷에서 찾아봐야 하는 일인지 (AI를 부르기 전에 글로 먼저 거른다: 쓸데없는 검색·비용을 줄이려고)
const WEB_WORDS = /검색|찾아|알아봐|조사|리서치|최신|최근|요즘|뉴스|기사|동향|트렌드|현황|시장|가격|시세|환율|주가|경쟁사|비교|통계|자료|출처|사이트|홈페이지|공고|채용|법령|규정|정책|발표|출시|research|search|look up|latest|recent|news|trend|market|price|competitor|compare|statistic|source|website/i;
export const needsWeb = (s: string) => WEB_WORDS.test(s) || urlsIn(s, 1).length > 0;

/** 가격·후기·경쟁사처럼 백과사전에는 없는 것을 찾는 일인지 */
export const needsMarket = (s: string) => /가격|시세|수강료|요금|경쟁사|유사\s*(코스|서비스|제품|상품)|리뷰|후기|평점|시장\s*조사|최저가|price|pricing|competitor|review|rating|similar (course|product|service)/i.test(s);
/** 백과사전 문서 제목이 검색어와 상관있는지: 흔한 말과 날짜를 뺀 낱말이 제목에 하나라도 있어야 한다 */
const COMMON = /^(\d+.*|년|월|일|한국|대한민국|국내|인기|최신|최근|비교|추천|방법|종류|정리|분석|조사|현황|및|the|of|and|in|for|best|top|latest|korea)$/i;
export const related = (query: string, title: string) => {
  const t = title.toLowerCase().replace(/\s+/g, "");
  return query.toLowerCase().split(/[\s,/·]+/).filter((w) => w.length >= 2 && !COMMON.test(w)).some((w) => t.includes(w) || (w.length >= 4 && w.includes(t) && t.length >= 2));
};

export type Source = { n: number; title: string; url: string };
/** 결과물에 출처 주소가 하나도 없으면 맨 끝에 '출처' 목록을 붙인다 */
export function ensureSources(md: string, sources: Source[], heading = "출처") {
  if (!sources.length || sources.some((s) => md.includes(s.url))) return md;
  return `${md.trimEnd()}\n\n## ${heading}\n${sources.map((s) => `${s.n}. [${s.title.replace(/[[\]]/g, "") || s.url}](${s.url})`).join("\n")}\n`;
}
