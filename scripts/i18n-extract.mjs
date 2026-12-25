// 번역할 글 모으기: tx("…") · trDeep(…) 안의 글 · 화면에 보이는 오류 메시지 · 추천 팀/질문 목록
// 사용법: node scripts/i18n-extract.mjs  → src/lib/i18n/keys.json (그리고 en.json에 빠진 글 수)
import ts from "typescript";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const HANGUL = /[가-힣]/;
const ALL_FILES = new Set(["src/lib/org/presets.ts", "src/lib/atlas/mockQuestions.ts", "src/lib/plugins/types.ts"]);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs)$/.test(p) ? [p] : []; });
const keys = new Map();
const add = (k, where) => { if (k && HANGUL.test(k) && !/^[가-힣]+\/[가-힣]+$/.test(k)) keys.set(k, keys.get(k) ?? where); };
for (const f of [...walk("src"), "demo/sim.ts", "demo/main.tsx"]) {
  const src = readFileSync(f, "utf8"); const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const callee = (c) => ts.isIdentifier(c.expression) ? c.expression.text : ts.isPropertyAccessExpression(c.expression) ? c.expression.name.text : "";
  const inside = (n, names) => { for (let p = n.parent; p; p = p.parent) if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && names.includes(callee(p))) return true; return false; };
  const visit = (n) => {
    if (ts.isCallExpression(n) && ["tx", "txIn"].includes(callee(n))) {
      const a = n.arguments[callee(n) === "txIn" ? 2 : 0];
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) add(a.text, f);
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && HANGUL.test(n.text)) {
      if (ALL_FILES.has(f) || inside(n, ["trDeep"])) add(n.text, f);
      if ((ts.isNewExpression(n.parent) || ts.isCallExpression(n.parent)) && ["HttpError", "HttpErr", "Error"].includes(callee(n.parent))) add(n.text, f);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
const out = Object.fromEntries([...keys.entries()].sort((a, b) => a[1].localeCompare(b[1])));
writeFileSync("src/lib/i18n/keys.json", JSON.stringify(out, null, 1));
const en = JSON.parse(readFileSync("src/lib/i18n/en.json", "utf8"));
const missing = [...keys.keys()].filter((k) => !en[k]);
const stale = Object.keys(en).filter((k) => !keys.has(k));
console.log(`글 ${keys.size}개 · 영어 사전에 없는 것 ${missing.length}개 · 더 안 쓰는 것 ${stale.length}개`);
if (process.argv.includes("--missing")) writeFileSync(".tmp/missing.json", JSON.stringify(missing, null, 1));
