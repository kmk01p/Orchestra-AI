// 체험판 한 장짜리 HTML 만들기: node demo/build.mjs → demo/dist/index.html
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const root = decodeURIComponent(new URL("..", import.meta.url).pathname);
const r = await build({
  entryPoints: [root + "demo/main.tsx"], bundle: true, minify: true, write: false, format: "iife", target: "es2020",
  jsx: "automatic", alias: { "@": root + "src" }, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning",
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync(root + "src/app/globals.css", "utf8") + `
.demojump{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:55;display:flex;gap:10px;align-items:center;background:#fff;border:1px solid var(--line,#e3e6ee);border-radius:999px;padding:6px 6px 6px 14px;box-shadow:var(--shadow);font-size:13px;max-width:calc(100vw - 16px)}
@media (max-width:520px){.demojump span{display:none}}
.autodemo{position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:55;background:#fff;border:2px solid var(--ink);border-radius:14px;padding:8px 10px;box-shadow:var(--shadow);font-weight:600;max-width:calc(100vw - 24px);text-align:center}
@media (max-width:900px){.autodemo{bottom:70px;font-size:13px;padding:6px 8px;width:calc(100vw - 16px)}.autodemo .btn{padding:6px 10px;min-height:36px;font-size:13px}.autodemo>div:first-child{display:none}}`;
const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>오케스트라 체험판 — 팀장 한 명과 AI 팀</title>
<meta name="claude:search" content="오케스트라 체험판. 첫 화면부터 가입, 무료 AI 연결, 팀 만들기, 팀장과 대화까지 그대로 눌러 볼 수 있다. 팀장 한 명에게 말하면 개발·리서치·디자인·마케팅 팀원에게 일을 나눠 맡기고, 검수 팀원이 확인한 뒤 결재를 받는다. 3D 오피스, 작업 탭, 인사팀 비용 관리 포함.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet">
<style>${css}</style></head>
<body><div id="root"><div class="wrap muted" style="padding-top:80px;text-align:center">오케스트라를 여는 중…</div></div>
<script>${js}</script></body></html>`;
mkdirSync(root + "demo/dist", { recursive: true });
writeFileSync(root + "demo/dist/index.html", html);
console.log("demo/dist/index.html", (html.length / 1024).toFixed(0), "KB");
