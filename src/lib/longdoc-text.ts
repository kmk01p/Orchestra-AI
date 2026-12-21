import { tx } from "./i18n";
/** 긴 문서의 글 다듬기: 제목 단계 맞추기, 되풀이 지우기, 목차 붙여 합치기 (AI 없이) */

/** 제목에 이미 붙은 번호 ('1.', '1.2', '제3장', 'Ⅱ.', '가.') */
const NUM = /^\s*(?:제\s*\d+\s*[장절항]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ]+|[IVX]{1,4}(?=\.)|\d{1,2}(?:[.\-]\d{1,2})*(?=[.)\s])|[가나다라마바사아자차카타파하](?=\.))\s*[.)]?\s*/;
export const bareTitle = (t: string) => t.replace(/^#+\s*/, "").replace(/\*\*/g, "").replace(NUM, "").trim() || t.trim();
const same = (a: string, b: string) => { const f = (x: string) => bareTitle(x).replace(/[\s·.,:()]/g, ""); return f(a) === f(b); };

/** 절 글: 앞머리에 다시 쓴 제목은 빼고, 안쪽 제목은 '####'부터 시작하게 (코드 블록 안은 그대로) */
export function cleanSection(md: string, titles: string[]) {
  let body = md.trim().replace(/^```(?:markdown|md)\s*\n([\s\S]*?)\n```\s*$/, "$1").trim();
  for (let i = 0; i < 3; i++) {
    const first = body.split("\n", 1)[0];
    const bold = first.match(/^\*\*(.+)\*\*$/);
    if ((/^#{1,6}\s/.test(first) || bold) && titles.some((t) => same(bold ? bold[1] : first, t))) body = body.slice(first.length).trim();
    else break;
  }
  let code = false;
  const lines = body.split("\n");
  const levels = lines.flatMap((l) => { if (/^\s*```/.test(l)) code = !code; const m = !code && l.match(/^(#{1,6})\s/); return m ? [m[1].length] : []; });
  if (!levels.length) return body;
  const shift = 4 - Math.min(...levels);
  code = false;
  return lines.map((l) => {
    if (/^\s*```/.test(l)) code = !code;
    const m = !code && l.match(/^(#{1,6})(\s.*)$/);
    return m ? "#".repeat(Math.min(6, Math.max(4, m[1].length + shift))) + m[2] : l;
  }).join("\n");
}

export const ASK_RE = /\[(?:대표\s*확인\s*필요|확인\s*필요|Owner to confirm)\s*[:：]?\s*([^\]]*)\]/gi;

export type Sec = { idx: number; chapter: number; title: string; content: string };
/** 절들을 한 문서로: 제목 → 목차 → 장·절 → 대표 확인 목록 → 출처 */
export function assemble(title: string, chapters: { title: string }[], secs: Sec[], sources: { title: string; url: string }[] = []) {
  // 양식이 'Ⅰ. 제안개요', '제1장'처럼 번호를 정해 두었으면 그대로 쓰고, 아니면 1, 1.1 을 붙인다
  const own = chapters.length > 1 && chapters.every((c) => NUM.test(c.title) && bareTitle(c.title) !== c.title.trim());
  const chName = (i: number) => (own ? chapters[i].title.trim() : `${i + 1}. ${bareTitle(chapters[i].title)}`);
  const seen = new Set<string>();
  const toc: string[] = [], out: string[] = [], asks: string[] = [];
  chapters.forEach((_, ci) => {
    const list = secs.filter((s) => s.chapter === ci).sort((a, b) => a.idx - b.idx);
    if (!list.length) return;
    toc.push(`- ${chName(ci)}`); out.push(`## ${chName(ci)}`);
    list.forEach((s, k) => {
      const no = `${ci + 1}.${k + 1}`;
      if (list.length > 1) { toc.push(`  - ${no} ${bareTitle(s.title)}`); out.push(`### ${no} ${bareTitle(s.title)}`); }
      // 앞에서 똑같이 쓴 긴 문단은 한 번만 (표·목록·코드는 그대로)
      const paras = s.content.split(/\n{2,}/).filter((p) => {
        const key = p.replace(/\s+/g, " ").trim();
        if (key.length < 80 || /^[|>#`\-*\d]/.test(key)) return true;
        if (seen.has(key)) return false;
        seen.add(key); return true;
      });
      const body = paras.join("\n\n").trim();
      for (const m of body.matchAll(ASK_RE)) asks.push(`- ${list.length > 1 ? no : ci + 1}: ${m[1].trim() || bareTitle(s.title)}`);
      out.push(body);
    });
  });
  const uniq = [...new Set(asks)];
  const tail = [
    uniq.length ? `## ${tx("대표 확인이 필요한 곳")}\n\n${tx("자료에 없어서 지어내지 않고 비워 둔 곳이에요. 채워 주시면 완성돼요.")}\n\n${uniq.join("\n")}` : "",
    sources.length ? `## ${tx("출처")}\n\n${sources.map((s, i) => `${i + 1}. [${s.title.replace(/[[\]]/g, "") || s.url}](${s.url})`).join("\n")}` : "",
  ].filter(Boolean);
  return { text: [`# ${title}`, `## ${tx("목차")}\n\n${toc.join("\n")}`, ...out, ...tail].join("\n\n") + "\n", asks: uniq.length };
}
