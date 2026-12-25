// 리액트(React·Next.js) 결과물을 설치 없이 도는 HTML로 조립한다. 필요한 묶음은 앱 안에 들어 있다.
import { tx } from "../i18n";
import { findFile, type Site, type SiteFile } from "./files";
import { patchJs } from "./page";
import { runtime, type RunData } from "./react-run";

const CORE = new Set(["react", "react/jsx-runtime", "react/jsx-dev-runtime", "react-dom", "react-dom/client", "react-router-dom", "react-router", "zustand", "zustand/middleware", "@reduxjs/toolkit", "redux", "react-redux", "styled-components", "clsx", "classnames", "tailwind-merge", "class-variance-authority", "prop-types"]);
const PART: Record<string, "icons" | "charts" | "motion"> = { "lucide-react": "icons", recharts: "charts", "framer-motion": "motion", "motion/react": "motion" };
const CODE = /\.(jsx?|tsx?|mjs)$/i;
/** 팀원에게 알려 주는 '설치 없이 쓸 수 있는 것' 목록과 같다 (handlers.ts WEB_RULE) */
export const engine = async (part: "core" | "icons" | "charts" | "motion") => (await (part === "core" ? import("./react-core.gen") : part === "icons" ? import("./react-icons.gen") : part === "charts" ? import("./react-charts.gen") : import("./react-motion.gen"))).default;
export const selfless = (js: string) => `(function(){var s=document.currentScript;s&&s.remove()})();\n${js.replace(/<\/(script)/gi, "<\\/$1")}`;
const quiet = (js: string) => js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

export async function compiler() {
  const { transform } = await import("sucrase");
  return (code: string, path: string, imports = true, classic = false) => transform(code.replace(/\bimport\.meta\.env\b/g, "({MODE:'development',DEV:true,BASE_URL:'/'})").replace(/\bimport\.meta\b/g, "({})"), {
    transforms: ["jsx", ...(/\.(jsx|js|mjs)$/i.test(path) ? [] : ["typescript" as const]), ...(imports ? ["imports" as const] : [])],
    jsxRuntime: classic ? "classic" : "automatic", production: true, filePath: path,
  }).code;
}
export const words = () => ({ miss: tx("앱에 없는 부품이라 비슷한 모양으로 대신했어요: {0}"), none: tx("화면으로 띄울 리액트 부품을 찾지 못했어요.") });

/** 리액트 앱 → { 스크립트 글, CSS 파일들, 껍데기 } */
export async function buildApp(site: Site, route: string) {
  const app = site.app!, files = site.files, compile = await compiler();
  const links: RunData["links"] = {}, data: Record<string, string> = {}, problems: string[] = [], css: SiteFile[] = [], mods: string[] = [];
  const parts = new Set<"icons" | "charts" | "motion">();
  let router = false, hasRouter = false;
  const local = (spec: string, from: string) => {
    const roots = files.some((f) => f.path.startsWith("src/")) ? ["src/", ""] : ["", "src/"];
    const tries = /^[@~]\//.test(spec) ? roots.map((r) => `/${r}${spec.slice(2)}`) : spec.startsWith("/") ? [spec, `/public${spec}`] : spec.startsWith(".") ? [spec] : [];
    for (const t of tries) for (const x of ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts", "/index.jsx", "/index.js", ".json"]) {
      const parts = t.startsWith("/") ? [] : from.split("/").slice(0, -1);
      for (const s of (t + x).split("/")) { if (s === "..") parts.pop(); else if (s && s !== ".") parts.push(s); }
      const f = files.find((y) => y.path === parts.join("/")); if (f && !(x === "" && !/\.\w+$/.test(t))) return f;
    }
    if (!tries.length) return null;
    // 폴더를 다르게 적은 경우: 이름이 같은 파일이 하나뿐이면 그것
    const base = spec.split("/").pop()!.replace(/\.(jsx?|tsx?)$/, ""), same = files.filter((f) => f.path !== from && f.path.split("/").pop()!.replace(/\.(jsx?|tsx?)$/, "") === base);
    return same.length === 1 ? same[0] : findFile(files, spec.replace(/^[@~]/, ""), from);
  };
  const point = (spec: string, from: string): string => {
    if (CORE.has(spec)) { if (/router/.test(spec)) router = true; return `v:${spec}`; }
    if (PART[spec]) { parts.add(PART[spec]); return `v:${spec}`; }
    if (/^next(\/|$)/.test(spec)) return `n:${spec}`;
    const f = local(spec, from);
    if (/\.(s?css|less)$/i.test(spec)) { if (f && !css.includes(f)) css.push(f); return `${/\.module\./.test(spec) ? "k" : "c"}:${spec}`; }
    if (/\.(png|jpe?g|gif|webp|avif|svg|ico|mp4|woff2?)(\?.*)?$/i.test(spec)) { if (f && /svg$/i.test(f.path)) data[spec] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f.content)}`; return `i:${spec}`; }
    if (f && /\.json$/i.test(f.path)) { try { JSON.parse(f.content); data[f.path] = f.content; return `d:${f.path}`; } catch { problems.push(tx("{0} 파일을 읽지 못했어요: {1}", [f.path, "JSON"])); return `x:${spec}`; } }
    if (f && CODE.test(f.path)) { add(f); return `m:${f.path}`; }
    return `x:${spec}`;
  };
  function add(f: SiteFile) {
    if (links[f.path]) return;
    const mine: Record<string, string> = (links[f.path] = {});
    let js: string;
    try { js = patchJs(compile(f.content, f.path)); }
    catch (e) { problems.push(tx("{0} 파일을 읽지 못했어요: {1}", [f.path, (e as Error).message.replace(/^Error transforming [^:]*:\s*/, "").slice(0, 160)])); return; }
    if (/BrowserRouter|HashRouter|MemoryRouter|RouterProvider/.test(f.content)) hasRouter = true;
    for (const m of js.matchAll(/\brequire\(\s*(["'])([^"'\n]+)\1\s*\)/g)) mine[m[2]] ??= point(m[2], f.path);
    // 내보내기를 빠뜨린 화면도 쓸 수 있게 이름을 이어 준다
    const names = f.path === app.entry && !/\bexport\b|module\.exports/.test(f.content) ? [...new Set([...js.matchAll(/^(?:async\s+)?(?:function|const|class)\s+([A-Z]\w*)/gm)].map((m) => m[1]))] : [];
    mods.push(quiet(`(window.__orchM=window.__orchM||{})[${JSON.stringify(f.path)}]=function(module,exports,require){${js}\n${names.map((n) => `exports.${n}=${n};`).join("")}};`));
  }
  const get = (p: string) => files.find((f) => f.path === p)!;
  if (app.kind === "next") for (const p of app.next) for (const x of [...p.layouts, p.file]) add(get(x)); else add(get(app.entry));
  if (!css.length) css.push(...files.filter((f) => /\.css$/i.test(f.path)));
  const run = runtime({ kind: app.kind, entry: app.entry, route, wrap: router && !hasRouter, next: app.next, links, data, problems });
  const vendor = [await engine("core"), ...(await Promise.all([...parts].map(engine)))];
  const id = get(app.entry).content.match(/getElementById\(\s*["']([\w-]+)["']/)?.[1] ?? "root";
  return { vendor: vendor.map(selfless), mods, run: quiet(`window.__orch.words=${JSON.stringify(words())};`) + run, css, shell: app.shell ? get(app.shell).content : `<!DOCTYPE html><html><head><meta charset="utf-8"><title>App</title></head><body><div id="${id}"></div></body></html>`, id,
    source: files.filter((f) => links[f.path]).map((f) => f.content).join("\n") };
}
