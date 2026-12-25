// 참고 사이트에서 잰 숫자를 AI가 읽을 짧은 글로 바꾼다 (순수 함수)
export type TypeInfo = { size: number; weight: number; line: number; track: number; upper: boolean; color: string; align: string; font: string };
export type Look = {
  url: string; title: string; blocked: boolean; paper: string; fonts: string[]; areas: string[]; inks: string[];
  header: { h: number; bg: string; over: boolean; fixed: boolean; logo: string; menus: number; nav: TypeInfo | null; search: boolean; line: boolean } | null;
  display: TypeInfo | null; heading: TypeInfo | null; body: TypeInfo | null;
  buttons: { bg: string; color: string; border: string; radius: number | "pill"; h: number; padX: number; size: number; weight: number; upper: boolean; n: number }[];
  cards: { cols: number; gap: number; edge: number; w: number; ratio: number; imageBg: string; radius: number; shadow: boolean; border: boolean; name: TypeInfo | null; price: TypeInfo | null; slides: boolean; colors: boolean } | null;
  sections: { h: number; bg: string; full: boolean; cols: number; ratio: number; over: boolean; title: TypeInfo | null; prices: boolean; buttons: number; words: number }[];
  footer: { bg: string; color: string; cols: number } | null; list: string;
};

const type = (t: TypeInfo | null) => t ? [`${t.font} ${t.size}px`, `굵기 ${t.weight}`, t.line ? `줄간격 ${t.line}` : "", t.track ? `자간 ${t.track}em` : "", t.upper ? "모두 대문자" : "", t.color, t.align === "center" ? "가운데 정렬" : "왼쪽 정렬"].filter(Boolean).join(", ") : "";
const join = (a: (string | number | false | null | undefined)[]) => a.filter(Boolean).join(", ");

/** 잰 것 → 글. full이면 만들 때 쓰는 자세한 글, 아니면 고를 때 견주는 짧은 글 */
export function lookText(home: Look, list: Look | null, full = true): string {
  const cards = (list?.cards?.price ? list.cards : null) ?? home.cards ?? list?.cards, h = home.header;
  const out = [
    `바탕 ${home.paper}, 넓게 쓴 색 ${home.areas.join(" ")}, 글자색 ${home.inks.join(" ")}, 글꼴 ${home.fonts.join(" / ")}`,
    h && `머리글: ${join([`높이 ${h.h}px`, `바탕 ${h.bg}`, h.over && "첫 사진 위에 투명하게 겹침", h.fixed && "스크롤해도 위에 붙음", h.logo && `로고 ${{ left: "왼쪽", center: "가운데", right: "오른쪽" }[h.logo]}`, `메뉴 ${h.menus}개 안팎`, h.search && "검색칸 있음", h.line && "아래 얇은 선", h.nav && `메뉴 글씨 ${type(h.nav)}`])}`,
    home.display && `가장 큰 글씨: ${type(home.display)}`,
    full && home.heading && `칸 제목: ${type(home.heading)}`,
    full && home.body && `본문: ${type(home.body)}`,
    ...home.buttons.slice(0, full ? 3 : 1).map((b, i) => `단추 ${i + 1}: ${join([`바탕 ${b.bg}`, `글씨 ${b.color} ${b.size}px 굵기 ${b.weight}`, b.border && `테두리 ${b.border}`, b.radius === "pill" ? "알약 모양" : `모서리 ${b.radius}px`, `높이 ${b.h}px`, `좌우 안쪽 ${b.padX}px`, b.upper && "대문자"])}`),
    cards && `상품·콘텐츠 카드: ${join([`한 줄 ${cards.cols}개`, `사이 ${cards.gap}px`, `화면 가장자리 ${cards.edge}px`, cards.ratio && `사진 가로:세로 ${cards.ratio}`, cards.imageBg && `사진 바탕 ${cards.imageBg}`, `모서리 ${cards.radius}px`, cards.shadow ? "그림자 있음" : "그림자 없음", cards.border ? "테두리 있음" : "테두리 없음", cards.slides && "옆으로 넘김", cards.colors && "색상 견본 점", cards.name && `이름 ${type(cards.name)}`, cards.price && `가격 ${type(cards.price)}`])}`,
    full && home.sections.length && `첫 화면 위에서 아래로:\n${home.sections.map((s, i) => `  ${i + 1}) ${join([`높이 ${s.h}px`, `바탕 ${s.bg}`, s.ratio ? (s.full ? "화면 끝까지 꽉 찬 사진" : `사진 ${s.cols}칸`) : "사진 없음", s.ratio && `사진 비율 ${s.ratio}`, s.over && "글이 사진 위에", s.title && `제목 ${s.title.size}px 굵기 ${s.title.weight} ${s.title.align === "center" ? "가운데" : "왼쪽"}`, s.prices && "상품 가격 보임", s.buttons > 0 && `단추 ${s.buttons}개`, `글자 ${s.words}자`])}`).join("\n")}`,
    !full && `칸 ${home.sections.length}개, 꽉 찬 사진 ${home.sections.filter((s) => s.full).length}개`,
    home.footer && `바닥글: 바탕 ${home.footer.bg}, 글씨 ${home.footer.color}, 메뉴 ${home.footer.cols}줄`,
  ];
  return out.filter(Boolean).join("\n");
}

/** 창으로 열 수 없을 때(서버 설치형): HTML과 CSS 글에서 많이 쓴 값을 센다 */
export function cssLook(css: string): string {
  const count = (re: RegExp, f = (m: RegExpMatchArray) => m[1]) => { const n = new Map<string, number>(); for (const m of css.matchAll(re)) { const k = f(m).trim().toLowerCase(); if (k && !/var\(|inherit|initial|unset/.test(k)) n.set(k, (n.get(k) ?? 0) + 1); } return [...n.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]); };
  const full = (c: string) => (c.length === 4 ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c);
  const colors = [...new Set(count(/(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi).map(full))].slice(0, 10);
  const fonts = [...new Set(count(/font-family\s*:\s*([^;}{]+)/gi).map((f) => f.split(",")[0].replace(/["']/g, "")))].filter((f) => !/icon|awesome|swiper|slick/i.test(f)).slice(0, 4);
  const sizes = count(/font-size\s*:\s*([\d.]+(?:px|rem))/gi).slice(0, 8), radius = count(/border-radius\s*:\s*([^;}{!]+)/gi).slice(0, 4), weights = count(/font-weight\s*:\s*(\d{3})/gi).slice(0, 4);
  if (colors.length < 2 && !fonts.length) return "";
  return `많이 쓴 색 ${colors.join(" ")}\n글꼴 ${fonts.join(" / ")}\n글씨 크기 ${sizes.join(" ")}, 굵기 ${weights.join(" ")}\n모서리 ${radius.join(" ")}${/text-transform\s*:\s*uppercase/i.test(css) ? "\n대문자 글씨를 씀" : ""}`;
}

/** 웹 화면(홈페이지·쇼핑몰·앱 화면)을 만드는 일인지 */
const WHAT = /홈\s?페이지|웹\s?(사이트|페이지|화면|앱)|랜딩|쇼핑몰|온라인\s?(몰|스토어)|스토어|상세\s?페이지|메인\s?(화면|페이지)|첫\s?화면|화면\s?(디자인|설계|구현|개발)|\bUI\b|퍼블리싱|프런트|프론트|landing|web\s?(site|page|app)|website|storefront|home\s?page|front-?end|online (shop|store)/i;
const MAKE = /만들|만든|제작|디자인|개발|구현|퍼블리싱|코드|코딩|리뉴얼|고쳐|수정|HTML|CSS|리액트|React|Next\.?js|시안|목업|build|creat|design|develop|implement|code|mock-?up|redesign|deliverable/i;
export const isWebWork = (s: string) => WHAT.test(s) && MAKE.test(s);

/** 다른 사이트를 참고해 달라는 말이 들어 있는지 (이미 정한 참고 사이트를 다시 고를 때) */
export const wantsNewRef = (s: string) => /https?:\/\/|처럼|같은\s?(느낌|디자인|스타일|분위기)|스타일로|느낌으로|참고|모방|카피|벤치마킹|따라\s?만들|본떠|(다른|새로운?)\s?(사이트|디자인|스타일|느낌)|디자인.{0,12}(별로|마음에 안|바꿔|다시)|inspired|similar to|\blike\b|different (design|style|site)|reference|redesign/i.test(s);
