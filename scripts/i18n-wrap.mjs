// 화면 코드의 한국어 글자를 tx("...") 로 감싸는 도구 (한 번 돌리고, 새 화면을 만들 때 다시 돌려도 안전)
// 사용법: node scripts/i18n-wrap.mjs 파일...      → 바꾼 곳 수와, 손으로 봐야 할 곳 목록을 보여 줌
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";

const HANGUL = /[가-힣]/;
const SKIP_ATTR = new Set(["className", "key", "value", "name", "id", "type", "role", "href", "src", "htmlFor", "autoComplete", "inputMode", "lang", "dir"]);
const SKIP_CALL = new Set(["tx", "txIn", "api", "josa", "quoted", "includes", "startsWith", "endsWith", "test", "RegExp", "match", "replace", "split", "indexOf", "require", "fetch", "go", "setTab", "setOpen", "setKind", "setField", "goTab", "localStorage.setItem", "querySelector"]);

// --server: 엔진 알림처럼 '사람에게 보이는 글'만 감싼다 (AI에게 주는 지시문은 그대로)
// --all: 함수 안의 한국어 글을 모두 감싼다 (체험 모드 답처럼 전부 화면에 보이는 파일)
const MODE = process.argv.includes("--server") ? "server" : process.argv.includes("--all") ? "all" : "ui";
const SERVER_CALLS = new Set(["tell", "say", "log", "setActivity", "setAct", "ev", "tellFailure", "remember", "send", "notify", "add"]);
const SERVER_PROPS = new Set(["text", "summary", "reply", "reason", "label", "issues", "content", "title"]);
const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
let total = 0;
const manual = [];

for (const file of files) {
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = []; // [start, end, text]
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const inFunction = (n) => { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return true; return false; };
  const calleeName = (call) => {
    const e = call.expression;
    if (ts.isIdentifier(e)) return e.text;
    if (ts.isPropertyAccessExpression(e)) return ts.isIdentifier(e.expression) && e.expression.text === "localStorage" ? `localStorage.${e.name.text}` : e.name.text;
    return "";
  };
  const serverOK = (n) => {
    let c = n;
    for (let p = n.parent; p; c = p, p = p.parent) {
      if (ts.isCallExpression(p)) return p.expression !== c && SERVER_CALLS.has(calleeName(p));
      if (ts.isPropertyAssignment(p)) return p.initializer === c && SERVER_PROPS.has(p.name.getText(sf));
      if (ts.isTemplateSpan(p) || ts.isTemplateExpression(p) || ts.isConditionalExpression(p) || ts.isBinaryExpression(p) || ts.isParenthesizedExpression(p)
        || ts.isArrayLiteralExpression(p) || ts.isSpreadElement(p) || ts.isObjectLiteralExpression(p) || ts.isAwaitExpression(p) || ts.isAsExpression(p)) continue;
      return false;
    }
    return false;
  };
  const skipLiteral = (n) => {
    const p = n.parent;
    if (MODE === "server" && !serverOK(n)) return "server-skip";
    if (!p) return "no parent";
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return "import";
    if (ts.isCallExpression(p) && SKIP_CALL.has(calleeName(p))) return "call:" + calleeName(p);
    if (ts.isNewExpression(p)) return "new";
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return "compare";
    if (ts.isCaseClause(p)) return "case";
    if (ts.isPropertyAssignment(p) && p.name === n) return "key";
    if (ts.isElementAccessExpression(p)) return "index";
    if (ts.isLiteralTypeNode(p)) return "type";
    if (MODE !== "all" && ts.isArrayLiteralExpression(p) && !(ts.isConditionalExpression(p.parent) || ts.isSpreadElement(p.parent)) && !(MODE === "server" && serverOK(n))) return "array";
    if (ts.isJsxAttribute(p) && SKIP_ATTR.has(p.name.getText())) return "attr";
    if (ts.isTemplateSpan(p) || ts.isTaggedTemplateExpression(p)) return "template";
    return null;
  };
  const tplToCall = (n) => {
    // `${a}에게 ${b}` → tx("{0}에게 {1}", [a, b])
    let text = n.head.text.replace(/[{}]/g, (c) => c);
    const args = [];
    n.templateSpans.forEach((s, i) => { text += `{${i}}` + s.literal.text; args.push(s.expression.getText(sf)); });
    return `tx(${JSON.stringify(text)}, [${args.join(", ")}])`;
  };
  // 문장 단위로 묶기: <p>안녕 {name}님, {n}개 남았어요</p> → {tx("안녕 {0}님, {1}개 남았어요", [name, n])}
  const inlineExpr = (c) => {
    if (!ts.isJsxExpression(c) || !c.expression) return false;
    const t = c.expression.getText(sf);
    return !/<[A-Za-z>]/.test(t) && !t.includes("=>") && !/\.map\(/.test(t) && !/\btx\(/.test(t);
  };
  const wrapInner = (t) => t.replace(/"([^"\\]*[가-힣][^"\\]*)"/g, (m, x) => (/^[가-힣]+\/[가-힣]+$/.test(x) ? m : `tx(${JSON.stringify(x)})`));
  const jsxRuns = (kids) => {
    const runs = []; let cur = [];
    for (const c of kids) {
      if ((ts.isJsxText(c)) || inlineExpr(c)) cur.push(c);
      else { if (cur.length) runs.push(cur); cur = []; runs.push(c); }
    }
    if (cur.length) runs.push(cur);
    return runs;
  };
  const doRun = (run) => {
    // 앞뒤의 빈 줄 텍스트는 빼고
    while (run.length && ts.isJsxText(run[0]) && !run[0].text.trim()) run.shift();
    while (run.length && ts.isJsxText(run[run.length - 1]) && !run[run.length - 1].text.trim()) run.pop();
    if (!run.some((c) => ts.isJsxText(c) && HANGUL.test(c.text))) { run.forEach((c) => ts.forEachChild(c, visit)); return; }
    let text = ""; const args = [];
    run.forEach((c, i) => {
      if (ts.isJsxText(c)) {
        let t = c.text;
        // JSX 규칙: 줄바꿈이 낀 빈칸은 사라지고, 같은 줄 빈칸은 남는다
        t = t.replace(/\s*\n\s*/g, (m) => "");
        if (i === 0) t = t.replace(/^\s+/, ""); if (i === run.length - 1) t = t.replace(/\s+$/, "");
        text += t;
      } else {
        const e = c.expression;
        if (ts.isStringLiteral(e) && !HANGUL.test(e.text)) { text += e.text; return; }
        text += `{${args.length}}`; args.push(wrapInner(e.getText(sf)));
      }
    });
    const first = run[0], last = run[run.length - 1];
    const lead = ts.isJsxText(first) ? first.text.match(/^\s*/)[0] : "";
    const trail = ts.isJsxText(last) ? last.text.match(/\s*$/)[0] : "";
    const L = lead && !lead.includes("\n") ? `{" "}` : lead;
    const R = trail && !trail.includes("\n") ? `{" "}` : trail;
    edits.push([ts.isJsxText(first) ? first.pos : first.getStart(sf), last.end, `${L}{tx(${JSON.stringify(text)}${args.length ? `, [${args.join(", ")}]` : ""})}${R}`]);
  };
  const visit = (n) => {
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      if (ts.isJsxElement(n)) ts.forEachChild(n.openingElement, visit);
      for (const r of jsxRuns(n.children)) Array.isArray(r) ? doRun(r) : visit(r);
      return;
    }
    if (ts.isJsxText(n) && HANGUL.test(n.text)) {
      const raw = n.text;
      const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
      const body = raw.trim().replace(/\s*\n\s*/g, " ");
      const keepL = lead.includes("\n") ? lead : lead ? " " : "";
      const keepR = trail.includes("\n") ? trail : trail ? " " : "";
      // JSX 안의 앞뒤 빈칸은 글자로 남겨야 띄어쓰기가 유지된다
      const L = keepL && !keepL.includes("\n") ? `{" "}` : keepL;
      const R = keepR && !keepR.includes("\n") ? `{" "}` : keepR;
      edits.push([n.pos, n.end, `${L}{tx(${JSON.stringify(body)})}${R}`]);
      return;
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && HANGUL.test(n.text)) {
      const why = skipLiteral(n);
      if (why === "server-skip") return;
      if (why) { if (!["import", "call:tx", "call:txIn", "call:josa", "call:quoted", "type", "key"].includes(why)) manual.push(`${file}:${lineOf(n)} [${why}] ${n.text.slice(0, 60)}`); return; }
      if (!inFunction(n)) { manual.push(`${file}:${lineOf(n)} [top-level] ${n.text.slice(0, 60)}`); return; }
      const inAttr = ts.isJsxAttribute(n.parent);
      edits.push([n.getStart(sf), n.getEnd(), inAttr ? `{tx(${JSON.stringify(n.text)})}` : `tx(${JSON.stringify(n.text)})`]);
      return;
    }
    if (ts.isTemplateExpression(n) && HANGUL.test(n.getText(sf))) {
      const why = skipLiteral(n);
      if (why === "server-skip") { ts.forEachChild(n, visit); return; }
      if (why) { manual.push(`${file}:${lineOf(n)} [${why}] ${n.getText(sf).slice(0, 60)}`); return; }
      if (!inFunction(n)) { manual.push(`${file}:${lineOf(n)} [top-level tpl] ${n.getText(sf).slice(0, 60)}`); return; }
      if (n.templateSpans.some((s) => HANGUL.test(s.expression.getText(sf)) && /`/.test(s.expression.getText(sf)))) { manual.push(`${file}:${lineOf(n)} [nested tpl] ${n.getText(sf).slice(0, 60)}`); return; }
      edits.push([n.getStart(sf), n.getEnd(), tplToCall(n)]);
      return;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, t] of edits) out = out.slice(0, s) + t + out.slice(e);
  if (!/import \{[^}]*\btx\b[^}]*\} from "@\/lib\/i18n"/.test(out)) {
    // "use client" 다음 줄에 import 추가
    const m = out.match(/^(["']use client["'];?\s*\n)/);
    out = m ? out.replace(m[1], `${m[1]}import { tx } from "@/lib/i18n";\n`) : `import { tx } from "@/lib/i18n";\n` + out;
  }
  writeFileSync(file, out);
  total += edits.length;
  console.log(`${file}: ${edits.length}곳`);
}
console.log(`\n바꾼 곳 ${total}개`);
if (manual.length) console.log(`\n손으로 볼 곳 ${manual.length}개:\n` + manual.join("\n"));
