// 미리보기에 쓰는 Tailwind·리액트 묶음 만들기: node scripts/preview/build.mjs → src/lib/preview/*.gen.ts
// 결과물의 실행 화면은 인터넷 없이도 떠야 하므로 CDN 대신 앱 안에 넣어 둔다. (필요할 때만 불러온다)
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const root = decodeURIComponent(new URL("../..", import.meta.url).pathname);
const ver = (p) => JSON.parse(readFileSync(`${root}node_modules/${p}/package.json`, "utf8")).version;
const preflight = readFileSync(`${root}node_modules/tailwindcss/src/css/preflight.css`, "utf8");
const r = await build({
  entryPoints: [`${root}scripts/preview/tw3-entry.mjs`], bundle: true, minify: true, write: false, format: "iife", target: "es2020", platform: "browser", logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"', "process.env.DEBUG": "undefined", "process.env.JEST_WORKER_ID": "undefined", "process.env.OXIDE": "undefined", "process.env.TAILWIND_MODE": "undefined", __dirname: '"/"', __OXIDE__: "false", __filename: '"/"', "process.versions.node": '"20.0.0"' },
  banner: { js: 'var process={env:{},cwd:function(){return"/"},stdout:{},stderr:{},platform:"browser",argv:[],versions:{node:"20"}},global=globalThis;' },
  plugins: [{ name: "no-node", setup(b) {
    // 파일을 읽는 곳은 preflight.css 하나뿐이라 글로 바꿔 넣는다
    b.onLoad({ filter: /tailwindcss[\\/]src[\\/]corePlugins\.js$/ }, (a) => ({ contents: readFileSync(a.path, "utf8").replace(/fs\.readFileSync\(\s*path\.join\(__dirname, '\.\/css\/preflight\.css'\),\s*'utf8'\s*\)/, () => JSON.stringify(preflight)), loader: "js" }));
    b.onResolve({ filter: /^(node:)?(fs|path|url|os|crypto|util|module|tty|v8|vm|assert|source-map-js|jiti|fast-glob|chokidar|sucrase|picocolors)$/ }, (a) => ({ path: a.path, namespace: "stub" }));
    b.onLoad({ filter: /picocolors/, namespace: "stub" }, () => ({ contents: "const id=(s)=>s;module.exports=new Proxy({},{get:(_,k)=>k==='createColors'?()=>module.exports:id})" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports={}" }));
  } }],
});
const js3 = r.outputFiles[0].text;
if (!js3.includes("box-sizing")) throw new Error("preflight.css was not inlined");
const js4 = readFileSync(`${root}node_modules/@tailwindcss/browser/dist/index.global.js`, "utf8");
const put = (f, name, v, js) => { writeFileSync(`${root}src/lib/preview/${f}`, `// 자동으로 만든 파일 (scripts/preview/build.mjs) · ${name} ${v} · MIT\n/* eslint-disable */\nexport default ${JSON.stringify(js)};\n`); console.log(f, name, v, (js.length / 1024).toFixed(0), "KB"); };
put("tw3.gen.ts", "tailwindcss", ver("tailwindcss"), js3);
put("tw4.gen.ts", "@tailwindcss/browser", ver("@tailwindcss/browser"), js4);

// 리액트: 하나(core)를 모두가 같이 쓴다. 아이콘·차트·애니메이션은 결과물이 쓸 때만 불러온다
const shared = { name: "shared-react", setup(b) {
  b.onResolve({ filter: /^react(-dom)?(\/(jsx-runtime|client))?$/ }, (a) => ({ path: a.path, namespace: "shared" }));
  b.onLoad({ filter: /.*/, namespace: "shared" }, (a) => ({ contents: `module.exports = window.__orchV[${JSON.stringify(a.path)}]` }));
} };
for (const [part, name] of [["core", "react"], ["icons", "lucide-react"], ["charts", "recharts"], ["motion", "framer-motion"]]) {
  const o = await build({ entryPoints: [`${root}scripts/preview/react-${part}.mjs`], bundle: true, minify: true, write: false, format: "iife", target: "es2020", platform: "browser", logLevel: "error",
    define: { "process.env.NODE_ENV": '"production"' }, plugins: part === "core" ? [] : [shared] });
  put(`react-${part}.gen.ts`, name, ver(name), o.outputFiles[0].text);
}
