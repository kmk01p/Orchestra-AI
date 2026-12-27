import { trDeep, tx } from "@/lib/i18n";
// 모의 모드(API 키 없음)용 '가짜 AI' — 비용 0원으로 전체 흐름을 체험하게 해 준다.
import { josa, quoted } from "@/lib/ko";
import { codeSample } from "./samples/code";
import { isSchool, sampleNote, sampleOf } from "./samples";
import { webPage } from "./samples/web";
import type { BotRow } from "./office";
import type { Triage } from "./handlers";

type Kind = Triage["steps"][number]["approval_kind"];
const APPROVAL_RULES: [RegExp, Kind, string][] = trDeep([
  [/배포|출시|공개|오픈|런칭|deploy|release|launch|publish|go live/i, "production_deploy", "서비스에 공개(배포)하기"],
  [/머지|merge|\bPR\b|반영/i, "code_merge", "코드 최종 반영(머지)"],
  [/메일|발송|보내|뉴스레터|광고 집행|e-?mail|send|newsletter|run (the )?ads?/i, "external_email", "외부로 발송하기"],
  [/결제|구매|환불|지불|pay|purchase|refund|checkout/i, "payment", "결제 진행하기"],
  [/수료증|졸업|학위|인증서|certificate|graduat|diploma/i, "certificate_issue", "수료증 발급하기"],
]);

// 말 속 단어로 알맞은 분야 찾기 (체험 모드 전용)
const FIELD_HINTS: [RegExp, RegExp][] = [
  [/조사|리서치|분석|기획|시장|경쟁|자료|비교|research|analy|plan|market|competit|compare|survey/i, /리서치|기획|자료|연구|research|plan|stud/i],
  [/개발|코드|버그|기능|앱|웹|서버|API|구현|고쳐|develop|code|bug|feature|\bapp\b|web|server|build|implement|fix/i, /개발|제작|develop|engineer|build/i],
  [/디자인|화면 구성|로고|시안|색|design|layout|logo|mockup|colou?r/i, /디자인|design/i],
  [/마케팅|광고|SNS|블로그|글|문구|뉴스레터|홍보|메일|공지|안내|marketing|\bads?\b|social|blog|post|copy|newsletter|promo|e-?mail|notice|announce/i, /마케팅|홍보|행정|marketing|promo|admin/i],
  [/강의|수업|커리큘럼|강의안|lecture|lesson|class|curricul|course/i, /강의|lectur|teach|instruct/i],
  [/퀴즈|실습|과제|문제|quiz|practice|exercise|assignment|homework/i, /실습|practice|lab/i],
  [/상담|질문 답|코칭|counsel|coach|question/i, /상담|counsel|coach|support/i],
  [/수료|입학|행정|admission|enrol|graduat|admin/i, /행정|admin/i],
  [/일정|정리|브리핑|회의록|요약|보고|schedule|organi[sz]e|brief|minutes|summar|report/i, /운영|행정|operat|admin/i],
];

function pick(team: BotRow[], text: string, used: Set<string>, busy: Map<string, number> = new Map()) {
  for (const [say, field] of FIELD_HINTS) {
    if (!say.test(text)) continue;
    // 같은 분야가 여러 명이면 덜 바쁜 사람부터
    const m = team.filter((x) => x.field && field.test(x.field) && !used.has(x.id)).sort((a, b) => (busy.get(a.id) ?? 0) - (busy.get(b.id) ?? 0))[0];
    if (m) return m;
  }
  return null;
}

// 같은 분야 팀원 여러 명이 한 일을 나눌 때 (체험 모드): 개발이면 화면·서버, 그 밖에는 앞부분·뒷부분
const SPLITS: [RegExp, string[]][] = trDeep([
  [/개발|develop|engineer/i, ["화면(프론트엔드)", "서버(백엔드)", "테스트·자동화"]],
  [/디자인|design/i, ["화면 시안", "아이콘·그림"]],
  [/마케팅|홍보|marketing|promo/i, ["글 쓰기", "SNS·광고 문구"]],
  [/리서치|연구|research|stud/i, ["자료 찾기", "비교·정리"]],
]);

export function mockTriage(lead: BotRow, team: BotRow[], text: string, busy: Map<string, number> = new Map(), title = ""): Triage {
  const t = text.trim();
  if (t.length < 14 && /안녕|하이|hello|\bhi\b|\bhey\b|thank|뭐해|고마워|감사|수고/i.test(t)) {
    return { reply: tx("안녕하세요! {0} {1}이에요. 할 일을 편하게 말씀해 주세요. 알맞은 팀원에게 나눠서 처리할게요.", [lead.name, lead.title]), action: "answer", questions: [], project: tx("일반"), steps: [], remember: [], due: "", start: "", repeat: null, based_on: [] };
  }
  const raw = t.replace(/\s+(써|만들어)\s?줘[.!]?$/, "").replace(/(해\s?줘|해주세요|부탁해|부탁드려요|요$|\.|!)/g, "").replace(/\s+/g, " ").trim();
  const max = /[가-힣]/.test(raw) ? 18 : 48; // 영어는 같은 뜻도 글자 수가 길다
  const short = (x: string) => { const y = (x.length <= max ? x : x.slice(0, max).replace(/\s+\S*$/, "") || x.slice(0, max)).trim(); return y ? y[0].toUpperCase() + y.slice(1) : tx("새 작업"); };
  const makers = team.filter((m) => !/검수|채점|QA|review|grad/i.test(m.field ?? ""));
  const used = new Set<string>();
  // "~하고/~해서 ~" 처럼 두 가지 일이면 두 단계로 나눈다
  // 줄을 나눠 자세히 쓴 부탁이나 로드맵에서 맡긴 일은 한 사람이 통째로 맡는다
  const lines = t.split("\n").map((x) => x.trim()).filter(Boolean), one = title || (lines.length > 1 && !/^(목표|대표)/.test(lines[0]) ? lines[0].replace(/(을|를)?\s*(만들어|써|정리해|조사해|해)\s?(줘|주세요)[.!]?$/, "") : "");
  const parts = one ? [one] : raw.split(/\s*(?:하고|해서|한 뒤|한 다음|그리고|,|\band then\b|\bthen\b|\band\b)\s+/i).filter((x) => x.length > 1).slice(0, 2);
  const steps: Triage["steps"] = [];
  // 대표가 팀원 이름을 콕 집으면 그 팀원에게 먼저 맡긴다 (분야가 안 맞으면 팀원이 알아서 넘긴다)
  const named = team.find((x) => x.name.length >= 2 && t.includes(x.name));
  for (const part of one || parts.length > 1 ? parts : [raw]) {
    const m = (named && !used.size ? named : null) ?? pick(makers, part, used, busy) ?? pick(makers, raw, used, busy) ?? makers.find((x) => !used.has(x.id)) ?? makers[0] ?? team[0];
    if (!m) break;
    used.add(m.id);
    const rule = APPROVAL_RULES.find(([re]) => re.test(part));
    // 같은 분야 팀원이 더 있고, 한 가지 일이면 나눠서 동시에 (대표가 이름을 콕 집었으면 나누지 않음)
    const mates = one || parts.length > 1 || (named && m.id === named.id) ? [] : makers.filter((x) => x.id !== m.id && x.field === m.field && !used.has(x.id));
    const split = mates.length ? SPLITS.find(([re]) => re.test(m.field ?? ""))?.[1] ?? [tx("앞부분"), tx("뒷부분"), tx("마무리")] : [];
    const crew = [m, ...mates].slice(0, Math.min(3, split.length || 1));
    crew.forEach((w, k) => {
      used.add(w.id);
      const piece = crew.length > 1 ? split[k] : "";
      steps.push({
        member: w.name, title: short(piece ? `${part} - ${piece}` : part), tier: w.model_tier, together: k > 0, pages: 0,
        brief: tx("목표: {0}\n전체 요청: {1}\n완료 기준: 바로 검토할 수 있는 결과물 1부\n하지 말 것: 결재 없이 외부 실행(배포·발송·결제){2}", [part, t,
          (named && w.id === named.id ? tx("\n담당 지정: 대표가 {0}에게 맡김", [w.name]) : "") +
          (piece ? tx("\n나눠 맡기: {0} 담당 {1}명이 동시에 나눠서 해요. 이 작업은 '{2}' 부분만", [w.field ?? "", crew.length, piece]) : "")]),
        approval_kind: k === crew.length - 1 ? rule?.[1] ?? "none" : "none", approval_summary: rule && k === crew.length - 1 ? `${short(part)} — ${rule[2]}` : "",
      });
    });
  }
  const names: string[] = [];
  for (const x of steps) { const m = team.find((y) => y.name === x.member)!; const w = tx("{0} 담당 {1}", [m.field, m.name]); if (x.together && names.length) names[names.length - 1] += `·${m.name}`; else names.push(w); }
  const needsOk = steps.some((x) => x.approval_kind !== "none");
  return {
    action: "delegate", questions: [],
    remember: [], due: "", start: "", repeat: null, based_on: [],
    project: /버그|오류|에러/.test(t) ? tx("버그수정") : /강의|수업|커리큘럼|퀴즈/.test(t) ? tx("수업준비") : tx("일반"),
    steps,
    reply: tx("알겠어요! {0}에게 맡길게요. 다 되면 다른 팀원이 확인한 뒤 알려 드릴게요.{1}", [names.join(tx("에게 먼저, 이어서 ")), needsOk ? tx(" 마지막 실행은 결재를 받고 진행해요.") : ""]),
  };
}

type MockTask = { title: string; brief: string; project: string; feedback: string | null };
/** 결과물 끝에 붙는 근거: 반영한 의견, 참고한 기억과 파일 */
const refs = (feedback: string | null, memories: string[], files: string[]) => [
  ...(feedback ? ["", tx("## 반영한 검수 의견"), feedback] : []),
  ...(memories.length ? ["", tx("## 참고한 회사 기억"), ...memories.map((m) => `- ${m}`)] : []),
  ...(files.length ? ["", tx("## 참고한 파일"), ...files.map((f) => `- ${f}`)] : []),
];

export function mockDeliverable(task: MockTask, version: number, memories: string[] = [], files: string[] = []) {
  return [`# ${task.title} (v${version})`, "", sampleNote(), "", sampleOf(task).text, ...refs(task.feedback, memories, files), ""].join("\n");
}

/** 문서 양식이 있으면 양식의 제목·표를 그대로 두고 괄호 안 안내 글만 채운다 (체험 모드) */
export function mockFromTemplate(task: { title: string; brief: string; project: string; feedback: string | null }, version: number, template: string) {
  const req = task.brief.split("\n")[0].replace(/^[^:：]{1,12}[:：]\s*/, "");
  let first = true;
  const body = template.split("\n").map((line) => {
    if (/^#\s/.test(line) && first) { first = false; return `# ${task.title} (v${version})`; }
    return line.replace(/\(([^()\n]{1,40})\)/g, (_, hint: string) => /날짜|기한|기간|일시|date/i.test(hint) ? new Date().toISOString().slice(0, 10) : /이름|작성자|담당|name/i.test(hint) ? task.project : tx("{0}: {1}", [hint, req.slice(0, 40)]));
  }).join("\n");
  return tx("> 모의 모드 산출물입니다. 정해 둔 문서 양식대로 썼어요. API 키를 넣으면 실제 AI가 내용을 채워요.\n\n{0}{1}", [body,
    task.feedback ? tx("\n\n## 반영한 검수 의견\n{0}\n", [task.feedback]) : ""]);
}

/** 코딩 작업의 첫 버전은 한 번 '수정 요청'을 받아 리뷰 왕복을 보여 준다. 지적은 결과물에 실제로 있는 문제여야 한다 */
export function mockReview(task: { title: string; brief: string; model_tier: string }, version: number) {
  const coding = task.model_tier === "coding", kind = codeKind(task);
  if (!coding) return { verdict: "pass" as const, summary: sampleOf(task).check, issues: [] };
  if (kind === "web") return version === 1
    ? { verdict: "revise" as const, summary: isSchool(task) ? tx("보기 좋고 잘 눌러져요. 그런데 수업 시간과 환불 안내가 없어요.") : tx("보기 좋고 잘 눌러져요. 그런데 배송비와 환불 안내가 없어요."),
      issues: [isSchool(task) ? tx("수업 시간, 한 반 인원, 환불 기준을 한 곳에 넣기") : tx("배송비, 도착일, 환불 기간을 한 곳에 넣기")] }
    : { verdict: "pass" as const, summary: tx("빠졌던 안내가 들어갔고, 휴대폰 화면과 버튼도 확인했어요."), issues: [] };
  const r = codeSample(kind, version > 1).review;
  return version === 1 ? { verdict: "revise" as const, summary: r.bad, issues: r.issues } : { verdict: "pass" as const, summary: r.good, issues: [] };
}

export function mockOpinion(bot: BotRow, topic: string) {
  const first = bot.responsibilities[0] ?? bot.title;
  return tx("{0} {1} 관점에서 보면 먼저 작게 시작해 반응을 보는 게 좋겠어요. 제 쪽에서 준비할 일은 바로 팀원에게 맡길게요.", [quoted(topic, "은/는"), first]);
}

// ───────── 회의 (체험 모드) ─────────
type Focus = [RegExp, string, string, string];
// [분야, 맡는 쪽, 첫 의견, 맡을 일]
const FOCUS: Focus[] = trDeep([
  [/개발|제작/, "만드는 쪽", "기능은 하나만 먼저 열면 좋겠어요. 세 개를 한꺼번에 만들면 2주, 하나면 3일이에요", "첫 화면 시안과 꼭 필요한 기능 1개 만들기"],
  [/QA|검수|품질/, "품질", "여는 날보다 먼저 멈출 기준을 정해요. 주문, 결제, 문의 이 세 가지가 안 되면 열지 않는 걸로요", "열기 전 확인할 10가지 목록 만들기"],
  [/마케팅|디자인|홍보/, "알리는 쪽", "모두에게 알리지 말고 이미 관심을 보인 사람부터 알려요. 그분들 반응이 좋았던 말을 다음 글에 쓰면 돼요", "먼저 알릴 사람 고르고 문구 3개 써 보기"],
  [/기획|리서치|연구|자료/, "조사", "정하기 전에 고객 5명에게 같은 질문 3개만 물어봐요. 이틀이면 추측을 줄일 수 있어요", "고객 5명에게 물을 질문 3개와 정리표 만들기"],
  [/운영|비서|행정|입학/, "일정", "여는 날에서 거꾸로 세면 사흘 전에는 다 끝나야 해요. 마지막 이틀은 비워 두고 싶어요", "여는 날부터 거꾸로 센 일정표 만들기"],
  [/교수|강의/, "수업", "1주차 90분만 먼저 만들어 5명에게 해 봐요. 어디서 막히는지 보고 나머지를 쓰면 다시 쓰는 일이 줄어요", "1주차 90분 수업안 만들기"],
  [/조교|TA|실습/, "실습", "문제는 5개면 충분해요. 첫 문제는 모두가 풀 수 있어야 끝까지 따라와요", "쉬운 것부터 5단계 실습 문제 만들기"],
  [/총장|학사|멘토|지도/, "전체 방향", "목표를 숫자 하나로 정해요. 그래야 무엇을 빼도 되는지 알 수 있어요", "이번 목표 숫자와 하지 않을 일 정하기"],
]);
const focusOf = (title: string): Focus => FOCUS.find(([re]) => re.test(title)) ?? [/./, tx("제 담당"), tx("이번 주에 끝낼 수 있는 가장 작은 일부터 정해요"), tx("맡은 일의 첫 결과물 만들기")];

export function mockMeetingLine(bot: { name: string; title: string }, topic: string, round: number, critic: boolean, userSaid: string | null) {
  const [, area, idea, plan] = focusOf(bot.title);
  if (userSaid) return tx("대표님 말씀(\"{0}\")을 기준으로 다시 볼게요. {1}에서는 '{2}'부터 그 방향으로 바꿀게요.", [userSaid.slice(0, 40), area, plan]);
  if (critic) return round === 0
    ? tx("일부러 반대로 볼게요. {0} 미루면 무엇을 잃나요? 답이 분명하지 않으면 범위를 반으로 줄여야 해요. 멈출 기준도 오늘 정해요.", [quoted(topic, "을/를")])
    : tx("좋아요, 그런데 담당과 날짜가 없는 일은 빼요. 사흘 안에 보여 줄 수 없는 일은 다음으로 미루면 좋겠어요.");
  return round === 0 ? tx("{0}에서 말씀드릴게요. {1}.", [area, idea]) : tx("그럼 저는 '{0}' 맡을게요. 사흘 뒤에 첫 결과를 보여 드릴게요.", [plan]);
}

/** 통화 (체험 모드): 부탁이면 팀장에게 전하고, 묻는 말이면 하고 있는 일을 알려 준다 */
export function mockCall(bot: { name: string; title: string }, work: { title: string; status: string; text: string }[], text: string): { say: string; task: string } {
  if (/해\s?줘|해\s?주세요|만들어|써\s?줘|고쳐|바꿔|부탁|추가|please|can you|could you|\b(make|write|fix|change|add|create)\b/i.test(text))
    return { say: tx("네, 알겠어요. 팀장님께 바로 전해서 일정에 넣을게요. 다 되면 결과물로 보여 드릴게요."), task: text };
  const now = work.find((w) => w.status !== "done" && w.status !== "failed"), done = work.find((w) => w.status === "done");
  const line = done?.text.split("\n").map((l) => l.replace(/^[#>\-*\s]+|[*_`|]/g, "").trim()).find((l) => l.length > 14 && l !== done.title);
  if (now) return { say: tx("지금은 \"{0}\" 일을 하고 있어요. 검수까지 끝나면 알려 드릴게요.", [now.title]), task: "" };
  if (done) return { say: tx("얼마 전에 \"{0}\" 일을 끝냈어요.", [done.title]) + (line ? ` ${tx("핵심만 말씀드리면, {0}", [line.slice(0, 110)])}` : "") + ` ${tx("고칠 곳이 있으면 지금 말씀해 주세요.")}`, task: "" };
  return { say: tx("아직 맡은 일이 없어요. 부탁하실 일을 말씀해 주시면 팀장님께 전할게요."), task: "" };
}

export function mockMeetingSummary(topic: string, goal: string, bots: { name: string; title: string }[], critic: string | null) {
  const work = bots.filter((b) => b.name !== critic);
  return {
    summary: tx("\"{0}\"에 대해 {1}명이 이야기했어요.{2} 범위를 줄여 사흘 안에 첫 결과를 보고, 그때 계속할지 정하기로 했어요.", [topic, bots.length, goal ? tx(" 목표: {0}.", [goal]) : ""]),
    decisions: [tx("사흘 뒤에 첫 결과를 같이 보고 계속할지 정하기"), ...work.slice(0, 3).map((b) => tx("{0}: {1}", [b.name, focusOf(b.title)[3]])),
      critic ? tx("{0} 짚은 대로, 담당과 날짜가 없는 일은 이번에 하지 않기", [josa(critic, "이/가")]) : tx("담당과 날짜가 없는 일은 이번에 하지 않기")],
    followups: work.map((b) => ({ owner: b.name, title: focusOf(b.title)[3], brief: tx("목표: {0}\n배경: 회의 \"{1}\"에서 정한 일\n완료 기준: 사흘 안에 같이 볼 수 있는 첫 결과 1부와 다음 할 일 3개", [focusOf(b.title)[3], topic]) })),
  };
}

/** 체험 모드: 팀원이 '내 분야가 아니다'라고 판단하면 알맞은 팀원에게 넘긴다 (대표가 이름을 콕 집었을 때만) */
export function mockHandoff(owner: BotRow, task: { title: string; brief: string }, team: BotRow[]) {
  if (!/담당 지정/.test(task.brief)) return null;
  const text = `${task.title} ${task.brief.split("\n")[0]}`;
  for (const [say, field] of FIELD_HINTS) {
    if (!say.test(text)) continue;
    if (owner.field && field.test(owner.field)) return null;
    const to = team.find((x) => x.id !== owner.id && x.field && field.test(x.field));
    if (to) return { to: to.name, reason: tx("{0} 일이라 {1}에게 맡기는 게 더 정확해요", [to.field, to.name]) };
  }
  return null;
}

const codeKind = (task: { title: string; brief: string }): "web" | "booking" | "order" => {
  const said = task.title + "\n" + task.brief;
  if (/예약|회의실|중복|booking|double.?book|reserv/i.test(said)) return "booking";
  if (/웹|페이지|사이트|화면|랜딩|홈페이지|\bapp\b|\bweb|page|\bsite|screen|landing/i.test(said)) return "web";
  return /서버|API|결제|계산|버그|오류|함수|테스트|코드|스크립트|\bcode\b|script|server|backend|payment|checkout|bug|\bfix|function|test/i.test(said) ? "order" : "web";
};

/** 체험 모드 코드 작업: 바로 열리는 웹페이지나, 진짜로 실행되는 작은 코드와 테스트. v1에는 실제로 빠진 것이 하나 있다 */
export function mockCode(task: MockTask, version: number, memories: string[] = [], refFiles: string[] = []) {
  const kind = codeKind(task), fixed = version > 1, fence = "```", head = [`# ${task.title} (v${version})`, "", sampleNote(), ""];
  if (kind === "web") return [...head,
    tx("## 만든 것"), tx("- 숫자를 밀면 맞는 것만 남는 소개 페이지 한 장이에요. 직접 눌러 보세요."), tx("- 휴대폰에서도 잘 보이고, 없는 후기나 실적은 쓰지 않았어요."),
    ...(fixed ? [tx("- 검수 의견대로 이용 조건과 환불 안내를 넣었어요.")] : []),
    "", tx("## 공개하기 전에"), tx("- 알림 신청은 아직 저장되지 않아요. 받을 곳을 정하면 연결할게요."), tx("- 가격과 환불 조건이 맞는지 한 번 더 봐 주세요."),
    ...refs(task.feedback, memories, refFiles), "", `${fence}file:index.html`, webPage(isSchool(task), fixed) + fence, ""].join("\n");
  const c = codeSample(kind, fixed);
  return [...head, tx("## 바꾼 내용"), ...c.changes.map((x) => `- ${x}`), "", tx("## 쓰는 법"), ...c.how.map((x, i) => `${i + 1}. ${x}`),
    ...refs(task.feedback, memories, refFiles), "",
    ...Object.entries(c.files).flatMap(([path, code]) => [`${fence}file:${path}`, code + fence, ""]), `${fence}run`, "node test.js", fence, ""].join("\n");
}

/** 체험판(브라우저)에서 보여 줄 실행 결과. 같은 코드를 Node로 돌렸을 때와 같다 (scripts/check-samples.mts) */
export function mockRun(task: { title: string; brief: string }, version: number) {
  const kind = codeKind(task);
  const c = codeSample(kind === "booking" ? "booking" : "order", version > 1);
  return version > 1 ? { exit_code: 0, stdout: c.out, stderr: "" }
    : { exit_code: 1, stdout: c.out.split("\n").slice(0, -1).join("\n"), stderr: `AssertionError [ERR_ASSERTION]: ${c.fail}` };
}
