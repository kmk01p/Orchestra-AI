import { z } from "zod";

/**
 * 검수 규칙 (순수 함수): 검수자(AI)가 지시서에 없는 것까지 요구해 일이 끝없이 되돌아가지 않게 한다.
 * - 고치라고 하려면 근거를 그대로 옮겨 적어야 한다: 빠진 것은 지시서에서, 틀린 것·위험한 것은 결과물에서
 * - 옮겨 적은 근거가 실제로 있는지는 앱이 확인한다. 근거가 없거나 취향이면 '참고 의견'으로만 남기고 되돌리지 않는다
 * - 숫자 계산은 AI 말고 앱이 직접 다시 한다 (작은 모델은 만드는 쪽도 검수하는 쪽도 계산을 자주 틀린다)
 */
export const ReviewSchema = z.object({
  issues: z.array(z.object({
    kind: z.enum(["missing", "wrong", "risk", "nice"]).describe("missing=지시서가 요구한 것이 빠짐, wrong=사실·계산이 틀림, risk=그대로 쓰면 위험함, nice=있으면 더 좋은 것"),
    quote: z.string().describe("근거를 원문 그대로 한 구절. missing이면 작업 지시서에서, wrong·risk면 산출물에서 옮겨 적는다. nice면 빈 문자열"),
    fix: z.string().describe("무엇을 어떻게 고칠지 구체적으로 한두 문장"),
  })).max(8).describe("찾은 것들을 하나씩. 고칠 것을 하나라도 찾았으면 반드시 여기에 적는다. 없으면 빈 배열"),
  summary: z.string().describe("위에 적은 것을 한두 문장으로 정리. 여기에만 문제를 적지 않는다"), // 뒤에 둔다: 작은 모델은 요약을 먼저 쓰면 할 말을 다 했다고 보고 issues를 비운다
});
export type Review = z.infer<typeof ReviewSchema>;
export type Verdict = { verdict: "pass" | "revise"; summary: string; issues: string[]; /** 되돌리지 않고 알리기만 할 의견 */ notes: string[] };

const flat = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
/** 옮겨 적은 구절이 원문에 있는지: 띄어쓰기·문장부호는 보지 않고, 조금 줄여 적은 것은 봐준다 */
export function quoted(quote: string, source: string): boolean {
  const q = flat(quote), s = flat(source);
  if (q.length < 4) return false;
  if (s.includes(q)) return true;
  // 앞뒤가 조금 달라도, 이어진 글자가 충분히 길게 겹치면 옮겨 적은 것으로 본다
  const need = Math.max(8, Math.ceil(q.length * 0.6));
  for (let i = 0; i + need <= q.length; i++) if (s.includes(q.slice(i, i + need))) return true;
  return false;
}

/** 파일 형식을 달라는 요구: 파일은 대표가 [내려받기]로 만들고 팀원은 글만 낼 수 있어서, 이것으로 되돌리면 끝나지 않는다 */
const FILE_ASK = /(?:\b|[^a-z])(?:pptx?|pdf|xlsx?|docx?|hwpx?)(?![a-z])|파워포인트|엑셀|워드\s*(?:파일|문서)|한글\s*파일|슬라이드\s*파일|파일\s*(?:형식|생성|첨부)/i;
/** 고칠 말이 모두 파일 이야기일 때만. 다른 내용도 함께 고치라고 했으면 되돌린다 */
const fileOnly = (i: { quote: string; fix: string }, content: string) => content.length > 400
  && i.fix.split(/(?<=[.!?])\s+|\n/).filter((x) => x.trim()).every((x) => FILE_ASK.test(x) || (FILE_ASK.test(i.quote) && /파일|형식|다운로드|내려받|링크|첨부|file|format|download/i.test(x)));

/** 검수자의 답 → 통과·고치기. basis: 지시서처럼 '요구'가 적힌 글, last: 마지막 고치기까지 끝났는지, sums: 앱이 직접 찾은 오류 (계산, 하지 않은 일) */
export function settle(r: Review, o: { basis: string; content: string; last: boolean; sums: string[] }): Verdict {
  const issues = [...o.sums], notes: string[] = [];
  for (const i of r.issues) {
    const fix = i.fix.trim();
    if (!fix) continue;
    const real = i.kind === "missing" ? quoted(i.quote, o.basis) && !o.last && !fileOnly(i, o.content) : i.kind !== "nice" && quoted(i.quote, o.content);
    (real ? issues : notes).push(i.quote.trim() && real ? `"${i.quote.trim().slice(0, 120)}": ${fix}` : fix);
  }
  return { verdict: issues.length ? "revise" : "pass", summary: r.summary.trim(), issues, notes };
}

/**
 * 하지 않은 일을 했다고 쓴 곳. 팀원은 변호사를 만나거나 서명을 받을 수 없으므로 "법률 검토가 완료되었습니다"는 늘 틀린 말이다.
 * 앞으로 할 일이나 확인 칸으로 적은 것("검토 완료 후", "검토 완료 여부", "[ ] 검토 완료")은 괜찮다
 */
const DONE = /(?:법률|법무|변호사|로펌|고문)[^\n.|]{0,24}(?:검토|자문|확인)[^\n.|]{0,8}(?:완료(?!\s*(?:후|전|하면|되면|여부|예정|필요|시|할|를|까지|일|하기|하세요|해\s*주|되지|하지|가\s*(?:필요|안)))|마쳤|마친|거쳤|거친(?!\s*(?:후|뒤|다음)))[^\n.|]{0,12}/;
export function falseClaims(md: string): string[] {
  const out: string[] = [];
  for (const line of md.split("\n")) {
    if (/\[\s?\]|확인 필요|아직|않았|않은|미완료/.test(line)) continue;
    const m = line.match(DONE);
    if (m && !out.includes(m[0].trim())) out.push(m[0].trim());
  }
  return out.slice(0, 4);
}

/**
 * 자료에 없는 설문 결과 같은 통계: "전체 63%가 불만을 지적"처럼 사람들의 의견을 숫자로 쓴 곳인데, 그 숫자가 받은 자료(지시서·참고 파일) 어디에도 없는 것.
 * 웹에서 찾은 출처가 적혀 있으면 앱이 원문을 갖고 있지 않으므로 보지 않는다 (위키백과는 시장 통계의 근거로 치지 않는다)
 */
const OPINION = /(\d+(?:\.\d+)?)\s*%\s*(?:이상|정도)?\s*(?:가|이|는|은|의)[^\n|%]{0,80}?(?:지적|응답|답했|답변|불만|만족|선호|꼽)/g;
export function looseStats(md: string, sources: string): string[] {
  if ((md.match(/https?:\/\/[^\s)|>]+/g) ?? []).some((u) => !/wikipedia\.org/i.test(u))) return [];
  const have = new Set([...sources.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|percent)/gi)].map((m) => Number(m[1])));
  const out: string[] = [];
  for (const line of md.split("\n")) {
    if (/예시|가정|목표|확인 필요/.test(line)) continue;
    for (const m of line.matchAll(OPINION)) if (!have.has(Number(m[1])) && !out.includes(m[0].trim())) out.push(m[0].trim());
  }
  return out.slice(0, 3);
}

// ───────── 계산 다시 해 보기 ─────────
const UNIT = "(?:\\s*(?:만\\s*원|원|만|명|개월|개|주|회|시간|건|일|월|%))?";
const NUM = `(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?${UNIT}`;
// 빼기·나누기는 앞뒤를 띄운 것만 계산식으로 본다 (날짜 2026-12-25, 범위 10-20, 1/5 같은 글과 헷갈리지 않게)
const OP = "(?:\\s*[×x*]\\s*|\\s*[+]\\s*|\\s+[-−–]\\s+|\\s*÷\\s*|\\s+/\\s+)";
const SUM = new RegExp(`(?<![\\d.,/-])(${NUM}(?:${OP}${NUM})+)\\s*(?:\\([^()|\\n]{0,30}\\))?\\s*(?:\\*\\*)?\\s*(=|\\|)\\s*(?:약\\s*)?(?:\\*\\*)?\\s*([-−]?\\s*${NUM})(?![\\d]|[.,]\\d|\\s*만)(?=\\s*(?:\\*\\*)?\\s*(?:원)?\\s*(?:[|).,·]|$|\\n|\\s))(?!${OP}\\d)`, "g");
function value(s: string): { n: number; pct: boolean } {
  const neg = /^[-−]/.test(s.trim()), n = Number(s.replace(/[^\d.]/g, ""));
  return { n: (neg ? -n : n) * (/만/.test(s) ? 10_000 : 1), pct: /%/.test(s) };
}
/** "매출 4,500,000 - 변동비 1,800,000 = 순이익 …"처럼 숫자 앞뒤에 붙은 이름을 걷어 낸다 */
const bare = (line: string) => line
  .replace(new RegExp(`(\\d(?:원|명|개|만\\s*원)?)\\s*\\([가-힣 ]{1,12}\\)(?=\\s*(?:[×x*+÷/=]|[-−–]\\s))`, "g"), "$1")
  .replace(/((?:\s[-−–]|[+=×÷])\s*)(?:\*\*)?[가-힣]{1,8}(?:\s[가-힣]{1,8})?\s*:?\s*(?=\d)/g, "$1");
/** "50명 × 90,000원 | 4,500,000"처럼 답이 함께 적힌 식을 다시 계산해서, 틀린 것만 돌려준다 */
export function wrongSums(md: string): { expr: string; said: string; right: string }[] {
  const out: { expr: string; said: string; right: string }[] = [];
  for (const line of md.split("\n")) for (const m of bare(line).matchAll(SUM)) {
    const parts = m[1].split(new RegExp(`(${OP})`)).filter((x) => x !== "");
    const nums = parts.filter((_, i) => i % 2 === 0).map(value).map((v) => (v.pct ? v.n / 100 : v.n));
    const ops = parts.filter((_, i) => i % 2 === 1).map((x) => x.trim());
    if (nums.some((n) => !Number.isFinite(n)) || nums.length !== ops.length + 1) continue;
    // 곱하기·나누기 먼저
    const terms = [nums[0]], signs: number[] = [1];
    ops.forEach((op, i) => {
      if (/[×x*]/.test(op)) terms[terms.length - 1] *= nums[i + 1];
      else if (/[÷/]/.test(op)) terms[terms.length - 1] /= nums[i + 1];
      else { terms.push(nums[i + 1]); signs.push(op === "+" ? 1 : -1); }
    });
    const right = terms.reduce((a, t, i) => a + t * signs[i], 0), said = value(m[3]);
    if (!Number.isFinite(right)) continue;
    // "4,500,000 ÷ 5,000,000 = 90%"처럼 답이 비율이면 비율로 견준다. 반올림한 답은 맞은 것으로 본다
    const want = said.pct ? right * 100 : right, gap = Math.abs(want - said.n);
    if (gap <= Math.max(1, Math.abs(want) * 0.01)) continue;
    if (/만/.test(m[3]) && gap <= 5_000) continue;
    const show = `${(Math.round(want * 100) / 100).toLocaleString("en-US")}${said.pct ? "%" : ""}`;
    if (!out.some((x) => x.expr === m[1].trim())) out.push({ expr: m[1].trim(), said: m[3].trim(), right: show });
    if (out.length >= 5) return out;
  }
  return out;
}

/** 바깥 사람에게 보내 달라는 부탁인지 (쓰기만 부탁한 것, 보내는 방법을 물은 것은 아님) */
export const wantsSend = (s: string) =>
  /(이메일|메일|문자|카톡|카카오톡|뉴스레터|email|e-mail)\s*(을|를|로|도)?\s*(바로\s*|지금\s*)?(보내|발송|전송)(?!\s*(는|할|하는)?\s*(방법|법|절차|시점|시간|일정|계획|현황|목록|문구|예정|전))/i.test(s)
  || /\bsend\b[^.\n]{0,40}\b(e-?mail|newsletter)\b/i.test(s);
