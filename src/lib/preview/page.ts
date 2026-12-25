// 결과물의 웹페이지 하나를 '바로 도는 한 장짜리 HTML'로 조립한다 (브라우저에서만).
// 나뉜 파일(CSS·JS·머리글·이미지)을 안에 넣고, 빌드가 필요한 Tailwind는 앱에 든 엔진으로 바꾼다.
import { findFile, isFullPage, type Site, type SiteFile } from "./files";
import { buildApp, compiler, engine, selfless, words } from "./react";
import { runtime } from "./react-run";
import { shim } from "./shim";

export type PageState = { key: string; path: string; search: string; hash: string; store: Record<string, Record<string, string>> };

const dataUrl = (type: string, s: string) => `data:${type};charset=utf-8,${encodeURIComponent(s)}`;
const TW_URL = /tailwind/i;
const V4 = /@import\s+["']tailwindcss|@theme\b|@tailwindcss\/browser|tailwindcss@4/;
const V3 = /@tailwind\b|@apply\b/;
const LOOKS_TW = /class(?:Name)?=["'][^"']*\b(?:(?:sm|md|lg):[\w-]+|(?:p|px|py|m|mx|my|mt|mb|gap)-\d+|text-(?:sm|lg|xl|\dxl)|bg-[a-z]+-\d{2,3}|max-w-\w+)\b/g;

/** 주소창을 쓰는 코드(location.href = 'cart.html' 등)를 미리보기 안에서 도는 것으로 바꾼다 */
export const patchJs = (js: string) => js
  .replace(/(?<![\w$.])(?:window|document|self|top|parent|globalThis)\.location\b/g, "window.__orch.loc")
  .replace(/(?<![\w$.])location(?=\s*\.\s*(?:href|assign|replace|reload|search|pathname|hash|origin|host|hostname|protocol|toString)\b)/g, "window.__orch.loc")
  .replace(/(^|[;{}\n(]\s*|=>\s*)location\s*=(?!=)/g, "$1window.__orch.loc =");

export async function buildPage(site: Site, st: PageState): Promise<string> {
  const { files } = site, route = st.path.startsWith("@app") ? st.path.slice(4) || "/" : null;
  // 리액트 앱이면 시작 HTML(껍데기)을 바탕으로, 나머지는 보통 페이지와 똑같이 조립한다
  const rx = route !== null ? await buildApp(site, route + st.search) : null;
  const page: SiteFile = rx ? { path: "index.html", content: rx.shell } : files.find((f) => f.path === st.path)!;
  const isPage = (f: SiteFile) => site.pages.some((p) => p.path === f.path);
  // 1) <!--#include virtual="shared/header.html" --> 처럼 서버가 끼워 주는 조각을 직접 끼운다
  const include = (html: string, from: string, depth = 0): string => depth > 5 ? html : html.replace(/<!--([\s\S]*?)-->/g, (all, body: string) => {
    if (/^\s*(file(name|path)?|파일)\s*[:：]/i.test(body)) return "";
    const name = body.match(/[\w가-힣@./-]+\.html?\b/i)?.[0], f = name ? findFile(files, name, from) : null;
    return f && f.path !== from && !isPage(f) && !isFullPage(f.content) ? include(f.content, f.path, depth + 1) : all;
  });
  let html = include(page.content, page.path);
  if (!isFullPage(html)) html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const make = (tag: string, text: string, attrs: Record<string, string> = {}) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.textContent = text; return e; };
  const local = (u: string | null) => !!u && !/^([a-z][\w+.-]*:|\/\/|#)/i.test(u);

  // 2) CSS
  const loose = [...site.loose.css];
  const cssOf = (css: string, from: string, depth = 0): string => css
    .replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g, (all, u: string) => { const f = depth < 5 && local(u) ? findFile(files, u, from) : null; return f && /css$/i.test(f.path) ? cssOf(f.content, f.path, depth + 1) : all; })
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, _q, u: string) => { if (!local(u)) return all; const f = findFile(files, u, from); return f && /svg$/i.test(f.path) ? `url("${dataUrl("image/svg+xml", f.content)}")` : "none"; });
  let tw: 0 | 3 | 4 = 0, styled = false;
  const want = (v: 3 | 4) => { if (tw !== 4) tw = v; };
  for (const l of [...doc.querySelectorAll<HTMLLinkElement>("link[href]")]) {
    const href = l.getAttribute("href")!;
    if (!/stylesheet/i.test(l.rel)) { if (local(href)) l.remove(); continue; }
    if (!local(href)) { if (TW_URL.test(href)) { want(/tailwindcss@4/.test(href) ? 4 : 3); l.remove(); } else { l.removeAttribute("integrity"); styled = true; } continue; }
    const f = findFile(files, href, page.path), css = f ? cssOf(f.content, f.path) : loose.shift();
    if (css !== undefined) { l.replaceWith(make("style", css)); styled = true; } else l.remove();
  }
  if (rx) {
    for (const f of rx.css) doc.head.append(make("style", cssOf(f.content, f.path).replace(/@(import\s+["'](?!tailwindcss)[^"'./][^;]*|plugin\s[^;]*|config\s[^;]*);/g, "")));
    styled = true;
    if (!doc.getElementById(rx.id)) { const d = doc.createElement("div"); d.id = rx.id; doc.body.prepend(d); }
  }
  if (doc.querySelector("style")) styled = true;
  // 연결을 빠뜨린 CSS도 쓴다
  if (!styled) for (const css of [...files.filter((f) => /\.css$/i.test(f.path)).map((f) => cssOf(f.content, f.path)), ...loose]) doc.head.append(make("style", css));

  // 3) 스크립트
  const js = site.loose.js.slice();
  const mods: Record<string, string> = {};
  const modUrl = (f: SiteFile): string => {
    const id = `orch:/${f.path}`;
    if (!(id in mods)) { mods[id] = ""; mods[id] = dataUrl("text/javascript", /\.json$/i.test(f.path) ? `export default ${f.content}` : modOf(f.content, f.path)); }
    return id;
  };
  const modOf = (src: string, from: string) => patchJs(src).replace(/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(["'])(\.{0,2}\/[^"']+)\2/g, (all, a: string, q: string, u: string) => { const f = findFile(files, u, from) ?? findFile(files, `${u}.js`, from); return f ? `${a}${q}${modUrl(f)}${q}` : all; });
  // <script type="text/babel">로 쓴 리액트 페이지: 리액트와 바벨을 인터넷 대신 앱에 든 것으로
  const all = [...doc.querySelectorAll("script")], KIT = /(^|[/@])(react|react-dom|babel-standalone|react-router(-dom)?|recharts|prop-types|@babel\/standalone|@remix-run\/router)([@/.]|$)/i;
  const kit = !rx && all.some((s) => /babel|jsx/i.test(s.type) || (/\/umd\//.test(s.src) && KIT.test(s.src)));
  const before: HTMLElement[] = [];
  if (kit) {
    const compile = await compiler(), late: HTMLElement[] = [];
    before.push(make("script", selfless(await engine("core"))));
    if (all.some((s) => /recharts/i.test(s.src))) before.push(make("script", selfless(await engine("charts"))));
    const bad: string[] = [];
    for (const s of all) {
      const src = s.getAttribute("src");
      if (src && !local(src) && KIT.test(src)) { s.remove(); continue; }
      if (!/babel|jsx/i.test(s.type)) continue;
      const f = src ? findFile(files, src, page.path) : null, text = f?.content ?? s.textContent ?? "";
      s.remove();
      try { late.push(make("script", patchJs(compile(text, "page.tsx", /^\s*(import|export)\s/m.test(text), true)).replace(/<\/(script)/gi, "<\\/$1"), { "data-orch": "" })); }
      catch (e) { bad.push((e as Error).message.slice(0, 200)); }
    }
    before.push(make("script", `window.__orch.words=${JSON.stringify(words())};window.exports=window.exports||{};${runtime({ kind: "kit", entry: "", route: "/", wrap: false, next: [], links: {}, data: {}, problems: bad })}`));
    doc.body.append(...late);
  }
  for (const s of [...doc.querySelectorAll("script:not([data-orch])")] as HTMLScriptElement[]) {
    if (rx && s.src && local(s.getAttribute("src")) && /\.(jsx?|tsx?)$/i.test(s.getAttribute("src")!)) { s.remove(); continue; }
    const src = s.getAttribute("src"), mod = s.type === "module";
    if (src && !local(src)) { if (TW_URL.test(src)) { want(/@tailwindcss\/browser|tailwindcss@4/.test(src) ? 4 : 3); s.remove(); } else s.removeAttribute("integrity"); continue; }
    const f = src ? findFile(files, src, page.path) : null;
    let text = s.textContent ?? "";
    if (src) {
      if (f && /tailwind\.config/.test(f.path)) { s.remove(); continue; }
      const got = f ? f.content : js.shift();
      if (got === undefined) { s.remove(); continue; }
      text = got; s.removeAttribute("src");
      // 안에 넣으면 defer가 듣지 않으므로, 화면이 다 그려진 뒤 돌도록 맨 뒤로 옮긴다
      if (s.defer || s.async) { s.removeAttribute("defer"); s.removeAttribute("async"); if (!mod) doc.body.append(s); }
    }
    if (!s.type || /javascript|module|babel|jsx/i.test(s.type)) s.textContent = (mod ? modOf(text, f?.path ?? page.path) : patchJs(text)).replace(/<\/script/gi, "<\\/script");
  }
  for (const e of doc.querySelectorAll("*")) for (const a of [...e.attributes]) if (/^on/i.test(a.name) && a.value.includes("location")) e.setAttribute(a.name, patchJs(a.value));

  if (rx) { before.push(...rx.vendor.map((v) => make("script", v))); doc.body.append(...[...rx.mods, rx.run].map((m) => make("script", m))); }

  // 4) 그림: 결과물에 든 SVG는 넣고, 말로만 적힌 그림은 회색 자리 그림으로
  for (const e of doc.querySelectorAll("img[src], source[src], video[poster]")) {
    const at = e.hasAttribute("src") ? "src" : "poster", u = e.getAttribute(at), f = local(u) ? findFile(files, u!, page.path) : null;
    if (f && /svg$/i.test(f.path)) e.setAttribute(at, dataUrl("image/svg+xml", f.content));
    else if (local(u) && e.tagName === "IMG") { e.setAttribute("data-orch-img", u!); e.setAttribute("src", "data:,"); }
  }
  doc.querySelectorAll('base, meta[http-equiv="Content-Security-Policy" i], meta[http-equiv="refresh" i]').forEach((e) => e.remove());

  // 5) Tailwind: 앱에 든 엔진으로 (필요할 때만 불러온다)
  const styles = [...doc.querySelectorAll("style")], css = styles.map((s) => s.textContent).join("\n");
  if (V4.test(css)) tw = 4; else if (!tw && (V3.test(css) || ((!styled || rx) && ((rx?.source ?? doc.body.innerHTML).match(LOOKS_TW)?.length ?? 0) > 5))) tw = 3;
  const head: HTMLElement[] = [];
  if (tw) {
    for (const s of styles) if (s.type === "text/tailwindcss" || V3.test(s.textContent ?? "") || V4.test(s.textContent ?? "") || /@layer\b|\btheme\(/.test(s.textContent ?? "")) s.type = tw === 4 ? "text/tailwindcss" : "text/orch-tw3";
    if (tw === 4 && !/@import\s+["']tailwindcss/.test(css)) { const own = doc.querySelector('style[type="text/tailwindcss"]'); if (own) own.textContent = `@import "tailwindcss";\n${own.textContent}`; }
    const engine = tw === 4 ? (await import("./tw4.gen")).default : (await import("./tw3.gen")).default;
    head.push(make("script", `(function(){var s=document.currentScript;s&&s.remove()})();\n${engine.replace(/<\/(script)/gi, "<\\/$1")}`));
    const cfg = tw === 3 && files.find((f) => /(^|\/)tailwind\.config\.\w+$/.test(f.path));
    if (cfg) {
      const js = await compiler().then((c) => c(cfg.content, "tailwind.config.ts")).catch(() => "");
      head.push(make("script", `try{window.tailwind.config=(function(module,exports,require){${js.replace(/<\/(script)/gi, "<\\/$1")}\n;return module.exports.default||module.exports}).apply(null,(function(m){return[m,m.exports,function(){return function(){}}]})({exports:{}}))}catch(e){console.warn(e)}`));
    }
  }
  if (Object.keys(mods).length) head.unshift(make("script", JSON.stringify({ imports: mods }).replace(/</g, "\\u003c"), { type: "importmap" }));
  head.unshift(...before);
  const texts = Object.fromEntries(files.filter((f) => /\.(json|html?|txt|csv|svg|xml|md)$/i.test(f.path) && f.path !== page.path).map((f) => [f.path, f.content]));
  head.unshift(make("script", shim({ ...st, path: route !== null ? route.slice(1) : st.path, files: texts })));
  doc.head.prepend(...head);
  return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
}
