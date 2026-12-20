/**
 * 회사 기억: DB 없이 쓰는 글자 도구 (서버와 체험판이 같이 쓴다)
 */
export type MemoryKind = "preference" | "fact" | "decision" | "result" | "note";
export type MemorySource = "user" | "lead" | "system";
export const KIND_LABEL: Record<MemoryKind, string> = { preference: "선호", fact: "사실", decision: "결정", result: "한 일", note: "메모" };

// ───────── 글자 검색 점수 (두 글자 조각이 얼마나 겹치나) ─────────
function grams(s: string) {
  const t = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const out = new Set<string>();
  for (const w of t.split(" ")) {
    if (w.length === 1) out.add(w);
    for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
  }
  return out;
}
export function textScore(query: string, content: string) {
  const q = grams(query), c = grams(content);
  if (!q.size || !c.size) return 0;
  let hit = 0;
  for (const g of c) if (q.has(g)) hit++;
  return hit / Math.sqrt(q.size * c.size);
}

/** 대표 말 속 '기억해 줘' 찾기 (체험 모드와 AI 모드 둘 다 쓰는 기본 규칙) */
export function rememberRequest(text: string) {
  const m = text.trim().match(/^(?:기억해\s?(?:줘|주세요|둬|둬요)?|메모해\s?(?:줘|주세요|둬)?|잊지\s?마(?:세요)?)\s*[:：,.]?\s*([\s\S]{2,})$/);
  return m ? m[1].trim() : null;
}

/** "기억해 줘" 내용이 어떤 기억인지 대충 고르기: 결정 / 선호(말투·방식 요청) / 사실 */
export function guessKind(text: string): "decision" | "preference" | "fact" {
  if (/정했|결정|하기로|확정/.test(text)) return "decision";
  if (/좋아|싫어|말투|원해|하지 ?마|선호|금지|항상|절대|꼭|말고|써 ?(?:줘|주세요|요)|해 ?(?:줘|주세요)|으로 (?:써|해)|로 (?:써|해)/.test(text)) return "preference";
  return "fact";
}

/** 결과물에서 한 줄 요약 꺼내기 (제목·인용·표 제외한 첫 문장) */
export function firstLine(md: string) {
  for (const raw of md.split("\n")) {
    const l = raw.replace(/^[-*\d.\s]+/, "").replace(/\*\*/g, "").trim();
    if (!l || raw.startsWith("#") || raw.startsWith(">") || raw.startsWith("|") || raw.startsWith("```")) continue;
    return l.slice(0, 160);
  }
  return "";
}
