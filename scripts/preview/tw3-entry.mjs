// 미리보기용 Tailwind 3 (브라우저에서 도는 한 덩어리). scripts/preview/build.mjs 가 묶는다.
// 페이지에 있는 <style type="text/orch-tw3"> 의 CSS(@tailwind, @apply 포함)를 실제 CSS로 바꿔 끼운다.
import postcss from "postcss";
import processTailwindFeatures from "tailwindcss/src/processTailwindFeatures.js";
import resolveConfig from "tailwindcss/src/public/resolve-config.js";

export async function compile(css, config, content) {
  const cfg = resolveConfig({ ...config, content: [], plugins: Array.isArray(config?.plugins) ? config.plugins.filter((p) => typeof p === "function" || p?.handler) : [] });
  const run = async (text) => (await postcss([(root, result) => processTailwindFeatures(({ createContext }) => () => createContext(cfg, [{ content, extension: "html" }]))(root, result)]).process(text, { from: undefined })).css;
  // 없는 클래스를 @apply 하면 전체가 멈춘다 → 그 클래스만 빼고 다시 (AI가 지어낸 클래스 하나 때문에 화면이 통째로 깨지지 않게)
  let text = css;
  const skipped = [];
  for (let i = 0; i < 40; i++) {
    try { return { css: await run(text), skipped }; }
    catch (e) {
      const bad = String(e?.message).match(/The `([^`]+)` class does not exist/)?.[1] ?? String(e?.message).match(/`@apply` cannot be used with `?\.?([^\s`]+)/)?.[1];
      if (!bad) return { css: null, skipped, error: String(e?.message ?? e) };
      const next = text.replace(/@apply([^;}]*)/g, (_, list) => `@apply${list.split(/(\s+)/).filter((c) => c !== bad).join("")}`).replace(/@apply\s*(!important\s*)?(?=[;}])/g, "");
      if (next === text) return { css: null, skipped, error: String(e.message) };
      skipped.push(bad); text = next;
    }
  }
  return { css: null, skipped, error: "too many unknown classes" };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.tailwind = window.tailwind || {};
  window.tailwind.config = window.tailwind.config || {};
  let out, last = "", timer = 0, busy = false;
  // 모양이 입혀지기 전의 맨 글자가 잠깐 보이지 않게
  const root = document.documentElement;
  root.style.visibility = "hidden";
  const show = () => { root.style.visibility = ""; };
  setTimeout(show, 3000);
  const build = async () => {
    timer = 0;
    if (busy) return soon();
    const src = [...document.querySelectorAll('style[type="text/orch-tw3"], style[type="text/tailwindcss"]')];
    // 화면 글 + 스크립트 안의 글까지 봐서, 스크립트가 나중에 그리는 클래스도 처음부터 만든다
    const html = document.documentElement.outerHTML;
    if (html === last) return;
    last = html;
    const css = src.map((s) => s.textContent).join("\n");
    busy = true;
    const r = await compile(/@tailwind\s+utilities/.test(css) ? css : `@tailwind base;@tailwind components;@tailwind utilities;\n${css}`, window.tailwind.config, html).finally(() => { busy = false; if (document.readyState !== "loading") setTimeout(show); });
    if (r.css === null) { console.warn("[preview] tailwind:", r.error); return; }
    if (!out) { out = document.createElement("style"); }
    out.textContent = r.css;
    if (!out.parentNode) { const at = src[0]; if (at) at.before(out); else document.head.append(out); }
  };
  const soon = () => { if (!timer) timer = setTimeout(build, 30); };
  new MutationObserver((l) => { if (l.some((m) => m.target !== out && !(m.addedNodes.length === 1 && m.addedNodes[0] === out))) soon(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("DOMContentLoaded", build);
  if (document.readyState !== "loading") build();
}
