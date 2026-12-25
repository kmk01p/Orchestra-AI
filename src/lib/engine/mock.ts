import { trDeep, tx } from "@/lib/i18n";
// 모의 모드(API 키 없음)용 '가짜 AI' — 비용 0원으로 전체 흐름을 체험하게 해 준다.
import { josa, quoted } from "@/lib/ko";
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
  const raw = t.replace(/(해\s?줘|해주세요|부탁해|부탁드려요|요$|\.|!)/g, "").replace(/\s+/g, " ").trim();
  const max = /[가-힣]/.test(raw) ? 18 : 48; // 영어는 같은 뜻도 글자 수가 길다
  const short = (x: string) => (x.length <= max ? x : x.slice(0, max).replace(/\s+\S*$/, "") || x.slice(0, max)).trim() || tx("새 작업");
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

export function mockDeliverable(task: { title: string; brief: string; project: string; feedback: string | null }, version: number, memories: string[] = [], files: string[] = []) {
  const req = task.brief.split("\n")[0].replace(/^[^:：]{1,12}[:：]\s*/, "");
  return tx("# {0} (v{1})\n\n> 모의 모드 산출물입니다. API 키를 넣으면 실제 AI가 이 자리에 결과물을 작성해요.\n\n## 요약\n- 요청: {2}\n- 프로젝트: {3}\n- 상태: 검토용 초안\n\n## 주요 내용\n1. 현재 상황을 정리했어요.\n2. 해결 방법 두 가지를 비교했어요.\n3. 추천안과 다음 할 일을 적었어요.\n\n| 항목 | 추천안 | 대안 |\n|---|---|---|\n| 걸리는 시간 | 2일 | 4일 |\n| 비용 | 낮음 | 보통 |\n| 위험도 | 낮음 | 보통 |\n{4}{5}\n## 다음 단계\n- 만든 팀원과 다른 사람이 독립적으로 확인\n- 되돌릴 수 없는 실행은 대표 결재 후 진행\n", [
    task.title, version, req, task.project,
    task.feedback ? tx("\n## 반영한 검수 의견\n{0}\n", [task.feedback]) : "",
    (memories.length ? tx("\n## 참고한 회사 기억\n{0}\n", [memories.map((m) => `- ${m}`).join("\n")]) : "") +
    (files.length ? tx("\n## 참고한 파일\n{0}\n", [files.map((f) => `- ${f}`).join("\n")]) : ""),
  ]);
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

/** 코딩 작업의 첫 버전은 한 번 '수정 요청'을 받아 리뷰 왕복을 보여 준다 */
export function mockReview(task: { model_tier: string }, version: number) {
  if (task.model_tier === "coding" && version === 1) {
    return { verdict: "revise" as const, summary: tx("예외 상황 처리가 빠져 있어요."), issues: [tx("빈 입력값이 들어왔을 때 처리 추가"), tx("테스트 방법 한 줄 추가")] };
  }
  return { verdict: "pass" as const, summary: tx("지시서의 완료 기준을 모두 충족했어요."), issues: [] };
}

export function mockOpinion(bot: BotRow, topic: string) {
  const first = bot.responsibilities[0] ?? bot.title;
  return tx("{0} {1} 관점에서 보면 먼저 작게 시작해 반응을 보는 게 좋겠어요. 제 쪽에서 준비할 일은 바로 팀원에게 맡길게요.", [quoted(topic, "은/는"), first]);
}

// ───────── 회의 (체험 모드) ─────────
const FOCUS: [RegExp, string, string][] = trDeep([
  [/개발|제작/, "만드는 쪽", "작게 나눠서 이번 주 안에 첫 버전을 만들 수 있어요"],
  [/QA|검수|품질/, "품질", "출시 전에 꼭 확인할 체크리스트를 먼저 정하면 좋겠어요"],
  [/마케팅|디자인|홍보/, "알리는 쪽", "누구에게 알릴지부터 정하면 메시지가 선명해져요"],
  [/기획|리서치|연구|자료/, "조사", "고객 3명에게 먼저 물어보고 정하면 실패가 줄어요"],
  [/운영|비서|행정|입학/, "일정", "담당과 마감일을 오늘 정해 두면 흐지부지되지 않아요"],
  [/교수|강의/, "수업", "1주차 내용을 먼저 만들어 반응을 보면 좋겠어요"],
  [/조교|TA|실습/, "실습", "실습 문제로 이해도를 바로 확인할 수 있어요"],
  [/총장|학사|멘토|지도/, "전체 방향", "목표를 숫자 하나로 정하면 모두가 같은 곳을 봐요"],
]);
const focusOf = (title: string): [RegExp, string, string] => FOCUS.find(([re]) => re.test(title)) ?? [/./, tx("제 담당"), tx("할 수 있는 것부터 바로 시작하면 좋겠어요")];

export function mockMeetingLine(bot: { name: string; title: string }, topic: string, round: number, critic: boolean, userSaid: string | null) {
  const [, area, idea] = focusOf(bot.title);
  if (userSaid) return tx("대표님 말씀(\"{0}\") 반영할게요. {1} 쪽에서는 그 방향에 맞춰 {2}요.", [userSaid.slice(0, 40), area, idea.replace(/요$/, "")]);
  if (critic) return round === 0
    ? tx("일부러 반대 의견을 낼게요. {0} 지금 하는 게 맞을까요? 비용과 시간이 생각보다 더 들 수 있어요.", [quoted(topic, "을/를")])
    : tx("앞 의견들 좋지만, 위험한 점 하나만 짚을게요. 마감일 없이 시작하면 길어져요. 날짜를 정해요.");
  return round === 0 ? tx("{0} 관점에서 {1} {2}.", [area, quoted(topic, "은/는"), idea]) : tx("앞 이야기를 들어 보니, 저는 {0} 일을 맡아서 이번 주 안에 첫 결과를 내 볼게요.", [area]);
}

export function mockMeetingSummary(topic: string, goal: string, bots: { name: string; title: string }[], critic: string | null) {
  return {
    summary: tx("\"{0}\"에 대해 {1}명이 이야기했어요.{2} 작게 시작해서 이번 주 안에 첫 결과를 보기로 했어요.", [topic, bots.length, goal ? tx(" 목표: {0}.", [goal]) : ""]),
    decisions: [tx("이번 주 안에 첫 결과물 만들기"), tx("각자 자기 분야를 맡기"), critic ? tx("{0} 짚은 위험(마감일)을 반영해 날짜 정하기", [josa(critic, "이/가")]) : tx("다음 회의에서 결과 같이 보기")],
    followups: bots.filter((b) => b.name !== critic).map((b) => ({ owner: b.name, title: tx("{0} — {1} 준비", [topic.slice(0, 14), focusOf(b.title)[1]]), brief: tx("목표: 회의 \"{0}\"에서 정한 {1} 부분 첫 결과 만들기\n완료 기준: 한 장 요약 + 다음 할 일 3개", [topic, focusOf(b.title)[1]]) })),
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

/**
 * 체험 모드 코드 작업: 진짜로 실행되는 작은 코드 + 테스트.
 * v1은 일부러 예외 처리를 빠뜨려 테스트가 실패하고, 검수 의견을 반영한 v2에서 통과한다.
 */
export function mockCode(task: { title: string; brief: string; project: string; feedback: string | null }, version: number, memories: string[] = [], refFiles: string[] = []) {
  const fixed = version > 1;
  const booking = /예약|회의실|중복/.test(task.title + task.brief);
  const files: Record<string, string> = booking ? {
    "src/booking.js": [
      tx("// 회의실 예약이 겹치는지 확인해요"),
      "function overlaps(a, b) {",
      "  return a.start < b.end && b.start < a.end;",
      "}",
      "",
      "function canBook(list, req) {",
      ...(fixed ? [tx("  if (!req || !(req.start < req.end)) return false; // 빈 시간·거꾸로 된 시간 막기")] : []),
      "  return !list.some((x) => x.room === req.room && overlaps(x, req));",
      "}",
      "",
      "module.exports = { canBook, overlaps };",
      "",
    ].join("\n"),
    "test.js": [
      'const assert = require("assert");',
      'const { canBook } = require("./src/booking");',
      'const list = [{ room: "A", start: 10, end: 11 }];',
      tx("assert.strictEqual(canBook(list, { room: \"A\", start: 10.5, end: 12 }), false, \"겹치는 예약은 막아야 해요\");"),
      tx("assert.strictEqual(canBook(list, { room: \"A\", start: 11, end: 12 }), true, \"바로 이어지는 예약은 돼요\");"),
      tx("assert.strictEqual(canBook(list, { room: \"B\", start: 10, end: 11 }), true, \"다른 방은 돼요\");"),
      tx("assert.strictEqual(canBook(list, { room: \"A\", start: 12, end: 12 }), false, \"길이가 0인 예약은 막아야 해요\");"),
      tx("console.log(\"테스트 4개 모두 통과\");"),
      "",
    ].join("\n"),
  } : {
    "src/check.js": [
      tx("// 입력값 정리"),
      "function cleanName(s) {",
      ...(fixed ? [tx("  if (typeof s !== \"string\") return \"\"; // 빈 입력 견디기")] : []),
      '  return s.trim().replace(/\\s+/g, " ");',
      "}",
      "",
      "module.exports = { cleanName };",
      "",
    ].join("\n"),
    "test.js": [
      'const assert = require("assert");',
      'const { cleanName } = require("./src/check");',
      tx("assert.strictEqual(cleanName(\"  홍  길동 \"), \"홍 길동\");"),
      tx("assert.strictEqual(cleanName(undefined), \"\", \"빈 입력도 견뎌야 해요\");"),
      tx("console.log(\"테스트 2개 모두 통과\");"),
      "",
    ].join("\n"),
  };
  const fence = "```";
  const lines = [
    `# ${task.title} (v${version})`,
    "",
    tx("> 모의 모드 산출물입니다. AI를 연결하면 실제 AI가 코드를 써요. 코드는 1회용 샌드박스에서 실제로 실행해 확인해요."),
    "",
    tx("## 바꾼 내용"),
    tx("- {0}를 만들었어요.", [booking ? "같은 회의실에 시간이 겹치는 예약을 막는 검사" : "입력값을 정리하는 함수"]),
    ...(fixed ? [tx("- 검수 의견대로 빈 입력·길이 0 같은 예외 상황을 처리했어요.")] : []),
    tx("- 테스트를 함께 넣었어요."),
    ...(task.feedback ? ["", tx("## 반영한 검수 의견"), task.feedback] : []),
    ...(memories.length ? ["", tx("## 참고한 회사 기억"), ...memories.map((m) => `- ${m}`)] : []),
    ...(refFiles.length ? ["", tx("## 참고한 파일"), ...refFiles.map((f) => `- ${f}`)] : []),
    "",
    ...Object.entries(files).flatMap(([path, code]) => [`${fence}file:${path}`, code + fence, ""]),
    `${fence}run`,
    "node test.js",
    fence,
    "",
  ];
  return lines.join("\n");
}
