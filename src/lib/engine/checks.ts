/**
 * 결과물 기계 검사 (AI에게 묻지 않는다): 답이 하나로 정해지는 것만 본다. 틀렸다고 확실할 때만 말한다.
 * 찾은 것은 검수 의견으로 들어가 만든 팀원이 오류 글을 보고 고친다. 코드를 실행하지는 않는다: 문법만 읽는다.
 */
import { Script } from "node:vm";
import { tx } from "../i18n";

const BLOCK = /```(?:file:)?([^\n`]*)\n([\s\S]*?)```/g;
const MODULE = /^\s*(?:import\s*[\w{*"']|export\s)|\bimport\.meta\b|^\s*(?:const|let|var)?[^\n]*\bawait\b/m;
const isJs = (n: string) => /\.c?js$/i.test(n);
function jsError(code: string): string {
  if (MODULE.test(code)) return ""; // 모듈과 맨 바깥 await는 여기서 읽을 수 없으니 판단하지 않는다
  try { new Script(code.replace(/^#!.*/, "")); return ""; } catch (e) { return e instanceof SyntaxError || (e as Error).name === "SyntaxError" ? (e as Error).message : ""; }
}
export function brokenCode(md: string): string[] {
  const out: string[] = [];
  for (const [, head, code] of md.matchAll(BLOCK)) {
    const name = head.trim();
    if (!/[./]/.test(name)) continue; // 이름이 있는 파일만. 설명에 넣은 짧은 조각은 일부만 적은 것일 수 있다
    if (isJs(name)) { const e = jsError(code); if (e) out.push(tx("{0} 파일에 문법 오류가 있어요: {1}", [name, e])); }
    else if (/\.json$/i.test(name) && !/tsconfig|jsconfig|\.vscode/i.test(name)) { try { JSON.parse(code); } catch (e) { out.push(tx("{0} 파일이 올바른 JSON이 아니에요: {1}", [name, (e as Error).message.slice(0, 160)])); } }
    else if (/\.html?$/i.test(name)) {
      if (/<html[\s>]/i.test(code) && !/<\/html>/i.test(code)) out.push(tx("{0} 파일이 끝까지 쓰이지 않았어요. </html> 까지 마무리해 주세요.", [name]));
      for (const [, attr, js] of code.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        if (/\bsrc\s*=/i.test(attr) || (/\btype\s*=/i.test(attr) && !/text\/javascript/i.test(attr))) continue;
        const e = jsError(js); if (e) out.push(tx("{0} 파일에 문법 오류가 있어요: {1}", [name, e]));
      }
    }
  }
  return [...new Set(out)].slice(0, 4);
}
