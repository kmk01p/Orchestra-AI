/**
 * 결과물(마크다운)에서 파일 꺼내기.
 * AI마다 파일 이름을 적는 방법이 달라서 흔한 모양을 모두 알아본다:
 *   ```file:index.html   ```html index.html   ```html title="index.html"
 *   첫 줄 주석 <!-- file: index.html --> · // app.js (CSS 주석도)
 *   바로 위 제목이나 설명에 적힌 이름 (### 3. Home – index.html)
 */
export type SiteFile = { path: string; content: string };
export type Site = {
  /** 이름을 아는 파일 모두 (압축으로 내려받을 때도 쓴다) */
  files: SiteFile[];
  /** 화면으로 띄울 수 있는 페이지. 첫 화면이 맨 앞 */
  pages: { path: string; label: string }[];
  /** 완전한 웹페이지면 true, 화면 조각만 있으면 false */
  full: boolean;
  /** 이름 없이 적힌 CSS·JS. 연결된 파일이 없을 때 대신 쓴다 */
  loose: { css: string[]; js: string[] };
  /** 리액트 앱: 시작 파일과 주소 목록. 페이지 경로는 "@app/주소" 모양이다 */
  app: ReactApp | null;
  /** 웹페이지는 없고 여기서 돌릴 수 없는 화면 코드(Vue·Svelte 등)만 있다 */
  needsBuild: boolean;
};

export type ReactApp = { kind: "main" | "component" | "next"; entry: string; shell: string | null; next: { route: string; file: string; layouts: string[] }[]; routes: string[] };

const EXT = "html?|css|scss|m?js|cjs|jsx|tsx?|json|svg|vue|svelte|py|java|kt|go|rs|php|rb|sh|sql|ya?ml|toml|xml|txt|csv|md";
// app/(shop)/products/[id]/page.tsx 처럼 괄호가 든 폴더까지
const PART = "\\[[\\w.]+\\]|[\\w가-힣@.\\-]+", NAME = `(?:(?:${PART}|\\([\\w-]+\\))/)*(?:${PART})\\.(?:${EXT})`;
const IN_INFO = new RegExp(`(?:^|[\\s:="'(])((?:\\./|/)?${NAME})(?=$|[\\s"')}])`, "i");
const IN_COMMENT = new RegExp(`^\\s*(?:<!--|/\\*+|//|#)\\s*(?:(?:file(?:name|path)?|path|파일(?:명| 이름)?|경로)\\s*[:：]?\\s*)?["'\`]?((?:\\./|/)?${NAME})(?![\\w.])`, "i");
const IN_TEXT = new RegExp(`(?:^|[^\\w가-힣@./-])((?:\\./|/)?${NAME})(?![\\w/])`, "gi");
/** 적힌 언어와 파일 이름이 어울리는지 (터미널 명령 위에 적힌 index.html 같은 것을 거른다) */
const FITS: Record<string, RegExp> = {
  html: /\.html?$/i, htm: /\.html?$/i, css: /\.(s?css)$/i, scss: /\.s?css$/i, tailwindcss: /\.css$/i, postcss: /\.css$/i, js: /\.([mc]?js|jsx)$/i, javascript: /\.([mc]?js|jsx)$/i, mjs: /\.m?js$/i,
  jsx: /\.(jsx|js|tsx)$/i, tsx: /\.tsx?$/i, ts: /\.tsx?$/i, typescript: /\.tsx?$/i, json: /\.json$/i, svg: /\.svg$/i, xml: /\.(xml|svg)$/i, vue: /\.vue$/i, svelte: /\.svelte$/i,
};
const PLAIN = /^(bash|sh|shell|zsh|console|terminal|text|txt|plaintext|diff|run|tree|output|log)$/i;

export const isFullPage = (s: string) => /<!doctype\s+html|<html[\s>]/i.test(s);
const isScreen = (s: string) => /<(div|section|main|header|footer|nav|form|button|table|article|aside|ul|h1|h2|svg|canvas)[\s>]/i.test(s);
export function cleanPath(p: string): string | null {
  const parts = p.trim().replace(/\\/g, "/").split("/").filter((x) => x && x !== ".");
  return !parts.length || parts.includes("..") || parts.length > 12 || p.length > 200 ? null : parts.join("/");
}

export function readSite(md: string): Site {
  const lines = md.replace(/\r/g, "").split("\n");
  const named = new Map<string, string>();
  const loose: Site["loose"] = { css: [], js: [] }, docs: string[] = [], bits: string[] = [];
  let above: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^\s{0,3}(`{3,}|~{3,})\s*(.*)$/);
    if (!open || (open[1][0] === "`" && open[2].includes("`"))) { if (lines[i].trim()) above = [...above.slice(-1), lines[i]]; continue; }
    const end = new RegExp(`^\\s{0,3}${open[1][0]}{${open[1].length},}\\s*$`), buf: string[] = [];
    while (++i < lines.length && !end.test(lines[i])) buf.push(lines[i]);
    const content = buf.join("\n") + "\n", info = open[2].trim();
    const lang = info.match(/^[\w+#-]+/)?.[0].toLowerCase() ?? "";
    const near = above; above = [];
    if (!content.trim()) continue;
    const fits = (p?: string | null) => (p && (!FITS[lang] || FITS[lang].test(p)) ? cleanPath(p) : null);
    let path = info.startsWith("file:") ? cleanPath(info.slice(5)) : fits(info.match(IN_INFO)?.[1]);
    if (!path && !PLAIN.test(lang)) {
      for (const l of buf.slice(0, 3)) if (!(l.trim().startsWith("#") && /^(css|scss|html)$/.test(lang)) && (path = fits(l.match(IN_COMMENT)?.[1]))) break;
      // 바로 위 두 줄 안에서, 맨 가까운 줄의 마지막 이름
      if (!path) for (const l of [...near].reverse()) { const hits = [...l.matchAll(IN_TEXT)].map((m) => fits(m[1])).filter(Boolean); if (hits.length) { path = hits[hits.length - 1]!; break; } }
    }
    // 같은 이름이 또 나오면 고친 부분만 적은 조각일 때가 많다 → 더 긴 쪽을 쓴다
    if (path) { if ((named.get(path)?.length ?? -1) <= content.length && named.size < 80) named.set(path, content); }
    else if (PLAIN.test(lang)) continue;
    else if (isFullPage(content)) docs.push(content);
    else if (/^(html|htm)$/.test(lang) && isScreen(content)) bits.push(content);
    else if (/^(jsx|tsx|js|javascript|ts|typescript|react)$/.test(lang) && isReact(content)) {
      const name = content.match(/export\s+default\s+(?:async\s+)?(?:function\s+|class\s+)?([A-Z]\w*)/)?.[1] ?? [...content.matchAll(/(?:function|const|class)\s+([A-Z]\w*)\s*(?:[:=(]|extends)/g)].pop()?.[1];
      const file = `src/${/createRoot|ReactDOM\.render/.test(content) && !/export\s+default/.test(content) ? "main" : name ?? ""}.${/^(ts|tsx|typescript)$/.test(lang) ? "tsx" : "jsx"}`;
      if (!file.startsWith("src/.") && (named.get(file)?.length ?? -1) <= content.length) named.set(file, content);
    }
    else if (/^(css|scss|tailwindcss|postcss)$/.test(lang)) loose.css.push(content);
    else if (/^(js|javascript|mjs)$/.test(lang)) loose.js.push(content);
  }
  // 이름 없는 웹페이지에 이름 붙이기
  const free = (first: string) => { if (!named.has(first)) return first; let n = 2; while (named.has(`page-${n}.html`)) n++; return `page-${n}.html`; };
  for (const c of docs) named.set(free("index.html"), c);
  const files = () => [...named].map(([path, content]) => ({ path, content }));
  const app = reactApp(files());
  const html = () => [...named].filter(([p]) => /\.html?$/i.test(p) && p !== app?.shell);
  let full = html().some(([, c]) => isFullPage(c));
  if (!full && !app) for (const c of bits) named.set(free("index.html"), c);
  const show = html().filter(([, c]) => (full ? isFullPage(c) : !app && isScreen(c)));
  const rank = (p: string) => (/(^|\/)index\.html?$/i.test(p) ? p.split("/").length : 100);
  const pages = show.map(([path, c]) => ({ path, label: titleOf(c, path) })).sort((a, b) => rank(a.path) - rank(b.path));
  if (app) pages.push(...app.routes.map((r) => ({ path: `@app${r}`, label: r })));
  // 부품 하나만 있는 글은 설명이 중심일 때가 많다 → 코드를 먼저 보여 주고 실행 화면은 고를 수 있게
  if (app && (app.kind !== "component" || /(^|\/)App\.\w+$/.test(app.entry))) full = true;
  if (!pages.length) full = false;
  const all = files(), needsBuild = !pages.length && (all.some((f) => /\.(jsx|tsx|vue|svelte)$/i.test(f.path)) || /```(jsx|tsx|vue|svelte)\b/i.test(md));
  return { files: all, pages, app, full, loose, needsBuild };
}

const CODE = /\.(jsx?|tsx?|mjs)$/i, SKIP = /(\.(test|spec|stories|config|d)\.\w+$)|(^|\/)(__tests__|node_modules|server|api)\//i;
/** 리액트 코드인지 (.js로 적은 것까지) */
const isReact = (s: string) => /(from\s+|require\()["'](react|next)(["'/-])/.test(s) || /(return|=>)\s*\(?\s*<([A-Za-z][\w.]*[\s/>]|>)/.test(s);
/** 여러 파일 중 어디서부터 돌리면 되는지: Next.js 주소 폴더 → main/index → App → 마지막에 적힌 화면 */
function reactApp(files: SiteFile[]): ReactApp | null {
  const code = files.filter((f) => CODE.test(f.path) && !SKIP.test(f.path)), views = code.filter((f) => isReact(f.content));
  if (!views.length) return null;
  const page = files.find((f) => /\.html?$/i.test(f.path) && /<script[^>]+src=["'][^"']+\.(jsx|tsx|ts)["']/i.test(f.content)) ?? files.find((f) => /(^|\/)public\/index\.html$/i.test(f.path));
  const base = { shell: page?.path ?? null, next: [] as ReactApp["next"] };
  const clean = (r: string) => `/${r.split("/").filter((x) => x && !/^(\(.*\)|@.*|index)$/.test(x)).join("/")}`;
  const appDir = code.filter((f) => /(^|\/)app\/(.*\/)?page\.\w+$/.test(f.path)), usesNext = files.some((f) => /["']next[/"']/.test(f.content));
  const start = code.find((f) => /(^|\/)(main|index)\.\w+$/.test(f.path) && /createRoot|hydrateRoot|\.render\(/.test(f.content)) ?? views.find((f) => /createRoot\(|ReactDOM\.render\(/.test(f.content));
  const appFile = views.find((f) => /(^|\/)App\.\w+$/.test(f.path));
  if (appDir.length && !start) {
    const root = appDir[0].path.match(/^(.*?(?:^|\/)app\/)/)![1];
    base.next = appDir.map((f) => { const dir = f.path.slice(root.length).split("/").slice(0, -1); return { route: clean(dir.join("/")), file: f.path, layouts: dir.concat("").map((_, i) => root + dir.slice(0, i).map((d) => `${d}/`).join("") + "layout").flatMap((p) => code.filter((x) => x.path.replace(/\.\w+$/, "") === p).map((x) => x.path)) }; });
  } else if (usesNext && !start && !appFile) {
    const inPages = code.filter((f) => /(^|\/)pages\//.test(f.path)), main = inPages.find((f) => /(^|\/)_app\.\w+$/.test(f.path));
    base.next = inPages.filter((f) => !/(^|\/)_\w+\.\w+$/.test(f.path)).map((f) => ({ route: clean(f.path.replace(/^.*?pages\//, "").replace(/\.\w+$/, "")), file: f.path, layouts: main ? [main.path] : [] }));
  }
  if (base.next.length) {
    const routes = base.next.map((p) => p.route).filter((r) => !r.includes("[")).sort((a, b) => a.length - b.length);
    return { ...base, kind: "next", entry: base.next[0].file, routes: routes.length ? routes : ["/"] };
  }
  // 주소가 나뉜 앱이면 페이지 고르기에 보여 줄 주소를 모은다 (값이 바뀌는 주소 :id 는 빼고)
  const routes = new Set(["/"]);
  for (const f of views) if (/react-router/.test(f.content)) for (const m of f.content.matchAll(/\bpath\s*[=:]\s*\{?\s*["'`]([^"'`:*]+)["'`]/g)) routes.add(`/${m[1].replace(/^\/|\/$/g, "")}`);
  const out = { ...base, routes: [...routes].slice(0, 30) };
  if (start) return { ...out, kind: "main", entry: start.path };
  const whole = appFile ?? views.filter((f) => /export\s+default|module\.exports/.test(f.content)).pop() ?? views[views.length - 1];
  return /function|=>|class/.test(whole.content) ? { ...out, kind: "component", entry: whole.path } : null;
}
function titleOf(html: string, path: string) {
  const t = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1].trim().replace(/&amp;/g, "&");
  // "가게 – 장바구니"처럼 앞뒤에 가게 이름이 붙는 일이 많아 파일 이름을 쓰되, 첫 화면 하나뿐이면 제목을 쓴다
  return path.replace(/^.*\//, "") + (t ? `\n${t}` : "");
}

/** 페이지에 적힌 주소가 어떤 파일을 가리키는지 */
export function findFile(files: SiteFile[], url: string, from = ""): SiteFile | null {
  if (/^([a-z][\w+.-]*:|\/\/)/i.test(url)) return null;
  let u = url.replace(/[?#].*$/, "");
  try { u = decodeURIComponent(u); } catch { /* 이상한 주소는 그대로 */ }
  if (!u) return null;
  const parts = u.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const x of u.split("/")) { if (x === "..") parts.pop(); else if (x && x !== ".") parts.push(x); }
  const want = parts.join("/"), get = (p: string) => files.find((f) => f.path === p);
  const direct = [want, `${want}.html`, want ? `${want}/index.html` : "index.html"].map(get).find(Boolean);
  if (direct) return direct;
  // 폴더를 다르게 적은 경우: 끝이 같은 파일이 하나뿐이면 그것
  const base = want.split("/").pop();
  for (const tail of [want, base]) if (tail) { const hit = files.filter((f) => f.path.endsWith(`/${tail}`) || f.path === tail); if (hit.length === 1) return hit[0]; }
  return null;
}
