// 검수 규칙 검사: node --import tsx scripts/test-review.ts
import { falseClaims, looseStats, quoted, settle, wantsSend, wrongSums, type Review } from "../src/lib/engine/review";
import { needsMarket, related } from "../src/lib/web-text";
import { CHECKER_RE, REVIEWER_RE } from "../src/lib/org/types";
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, extra: unknown = "") => { if (ok) pass++; else { fail++; console.log(`❌ ${name}`, extra); } };
const brief = "주간 커리큘럼 맵 완성. - 4주간 각 주제와 목표 명시. - 각 주마다 4회 수업(1시간)으로 구성. - 결과물은 PPT와 PDF.";
const doc = "예상 순이익은 약 200 만 원입니다. 법률 고문의 검토가 완료되었습니다.";
const go = (issues: Review["issues"], last = false, sums: string[] = []) => settle({ summary: "요약", issues }, { basis: brief, content: doc, last, sums });

check("근거: 띄어쓰기가 달라도 찾음", quoted("각 주마다 4 회 수업 (1시간)", brief));
check("근거: 지시서에 없는 말은 아님", !quoted("학부모와의 정기 소통 계획", brief) && !quoted("", brief) && !quoted("주간", brief));
check("지시서에 없는 요구 → 되돌리지 않고 의견으로", (() => { const v = go([{ kind: "missing", quote: "법적 동의서 최종 서명", fix: "서명 상태를 적어 주세요" }]); return v.verdict === "pass" && v.notes.length === 1; })());
check("지시서가 요구한 것이 빠짐 → 고치기", go([{ kind: "missing", quote: "각 주마다 4회 수업", fix: "수업을 4회로" }]).verdict === "revise");
check("마지막에는 빠진 것은 의견으로", go([{ kind: "missing", quote: "각 주마다 4회 수업", fix: "수업을 4회로" }], true).verdict === "pass");
check("틀린 사실은 마지막에도 고치기", go([{ kind: "wrong", quote: "법률 고문의 검토가 완료", fix: "검토 전이라고" }], true).verdict === "revise");
check("산출물에 없는 구절로 틀렸다고 하면 의견으로", go([{ kind: "wrong", quote: "순이익 2,800만 원", fix: "x" }]).verdict === "pass");
check("취향은 의견으로", go([{ kind: "nice", quote: "", fix: "사진" }]).verdict === "pass");
check("계산 오류는 AI가 통과시켜도 고치기", go([], true, ["계산"]).verdict === "revise");

const bad = (s: string) => wrongSums(s);
check("맞는 계산", !bad("| 총 매출 | 50 명 × 100,000 원 | 5,000,000 |\n| 부가세 | 5,000,000 × 1.1 | 5,500,000 |\n| 할인 | 50 명 × 90,000 원 (평균) | 4,500,000 |\n| 변동비 | 4,500,000 × 0.7 | 3,150,000 |").length, bad("| 할인 | 50 명 × 90,000 원 (평균) | 4,500,000 |"));
check("틀린 순이익", bad("순이익: 4,500,000 - 3,150,000 - 1,350,000 = 2,000,000")[0]?.right === "0", bad("순이익: 4,500,000 - 3,150,000 - 1,350,000 = 2,000,000"));
check("표 안의 틀린 답", bad("| 매출 | 70명 × 90,000원 | 63,000,000 |")[0]?.right === "6,300,000", bad("| 매출 | 70명 × 90,000원 | 63,000,000 |"));
check("굵은 글씨", bad("**10 × 20 = 300**")[0]?.right === "200", bad("**10 × 20 = 300**"));
check("퍼센트 답", !bad("1,350,000 ÷ 4,500,000 = 30%").length && bad("1,350,000 ÷ 4,500,000 = 44%").length === 1, bad("1,350,000 ÷ 4,500,000 = 30%"));
check("퍼센트 곱", !bad("4,500,000 × 70% = 3,150,000").length, bad("4,500,000 × 70% = 3,150,000"));
check("만 원", !bad("45만 원 × 10 = 450만 원").length && bad("45만 원 × 10 = 4,500만 원").length === 1, bad("45만 원 × 10 = 450만 원"));
check("섞인 식은 곱하기 먼저", !bad("1,000 + 2 × 500 = 2,000").length);
check("음수 답", !bad("1,000 - 3,000 = -2,000").length, bad("1,000 - 3,000 = -2,000"));
check("반올림은 봐줌", !bad("100 ÷ 3 = 33.3").length);
check("날짜·범위·분수·전화는 식이 아님", !bad("| 2026-12-25 | 5 |\n| 10-20 | 30 |\n1/5 가격 | 3 |\n| 010-1234-5678 | 1 |\n| 8-12세 | 10 |\n4 주간 × 4 회 수업").length, bad("| 2026-12-25 | 5 |\n| 10-20 | 30 |\n1/5 가격 | 3 |\n| 010-1234-5678 | 1 |\n| 8-12세 | 10 |"));
check("식 다음 칸이 답이 아닌 설명이면 보지 않음", !bad("| 4 주 × 4 회 | 주당 1시간 | 16 |").length);

check("보내 달라는 부탁", ["회원 A 에게 커리큘럼을 상세하게 설명하는 이메일을 보내", "고객에게 메일 발송해 줘", "send a welcome email to parents"].every(wantsSend));
check("쓰기만 부탁", !["환영 이메일을 써 줘", "이메일 보내는 방법 정리", "메일 발송 일정표", "이메일 마케팅 계획"].some(wantsSend), ["환영 이메일을 써 줘", "이메일 보내는 방법 정리", "메일 발송 일정표", "이메일 마케팅 계획"].filter(wantsSend));
check("시장 조사는 위키백과로 안 됨", needsMarket("10개 유사 코스의 가격, 기간, 리뷰") && !needsMarket("이차방정식의 역사 조사"));
check("상관없는 백과사전 문서 거르기", !related("2026 년 12 월 인기 온라인 교육 플랫폼 리뷰", "현대자동차") && !related("한국 온라인 코스 가격 비교", "평택시") && related("스크래치 프로그래밍 언어", "스크래치 (프로그래밍 언어)"));
check("검수 담당이 채점 담당보다 먼저", CHECKER_RE.test("검수 검토 주도") && !CHECKER_RE.test("채점 성적 주도") && REVIEWER_RE.test("채점 성적 주도"));
check("하지 않은 법률 검토를 했다고 쓴 곳", ["법률 고문의 검토가 완료되어 배포 전입니다", "이 양식은 법률 검토를 거친 버전입니다.", "> 본 양식은 **법률 고문의 검토가 완료**된 최종 버전", "변호사 확인을 마쳤습니다"].every((x) => falseClaims(x).length === 1), ["법률 고문의 검토가 완료되어 배포 전입니다", "이 양식은 법률 검토를 거친 버전입니다.", "> 본 양식은 **법률 고문의 검토가 완료**된 최종 버전", "변호사 확인을 마쳤습니다"].map((x) => falseClaims(x)));
check("앞으로 할 검토는 괜찮음", ["법률 검토 완료 후 발송", "- [ ] 법률 검토 완료", "법률 검토 완료 여부 확인", "변호사 검토는 아직 받지 않았습니다", "법률 검토가 완료되면 확정", "법률 검토 필요", "변호사의 검토를 거친 후 배포"].every((x) => !falseClaims(x).length), ["법률 검토 완료 후 발송", "법률 검토 완료 여부 확인", "법률 검토가 완료되면 확정", "변호사의 검토를 거친 후 배포"].map((x) => falseClaims(x)));
const long = "내용 ".repeat(200), file = (quote: string, fix: string, content = long) => settle({ summary: "", issues: [{ kind: "missing", quote, fix }] }, { basis: brief, content, last: false, sums: [] }).verdict;
check("PPT·PDF 파일을 달라는 요구로는 되돌리지 않음", file("결과물은 PPT와 PDF", "PPT 슬라이드 파일과 PDF 문서를 만들어 링크를 주세요") === "pass" && file("각 주마다 4회 수업", "수업을 4회로 나눠 주세요") === "revise");
check("파일 이야기에 진짜 빠진 것이 섞이면 고치기", file("결과물은 PPT와 PDF", "PPT 파일을 만들어 주세요. 각 주를 수업 4회로 나눠 주세요.") === "revise");
check("내용 없이 파일만 약속하면 고치기", file("결과물은 PPT와 PDF", "내용을 써 주세요", "PPT 파일 생성 중") === "revise");
check("이름이 붙은 식도 다시 계산", bad("매출 4,500,000 - 변동비 1,800,000 - 고정비 2,700,000 = 순이익 2,000,000")[0]?.right === "0" && bad("6,300,000(매출) - 2,520,000(변동비) - 2,700,000(고정비) = 2,800,000")[0]?.right === "1,080,000" && !bad("매출 6,300,000원 - 변동비 2,520,000원 - 고정비 2,700,000원 = 순이익 1,080,000원").length, [bad("매출 4,500,000 - 변동비 1,800,000 - 고정비 2,700,000 = 순이익 2,000,000"), bad("6,300,000(매출) - 2,520,000(변동비) - 2,700,000(고정비) = 2,800,000")]);
const stat = "전체 63% 가 '오류 발생 시 실시간 해결 불가'와 '강사 피드백 부족'을 지적";
check("자료에 없는 설문 통계", looseStats(stat, "참고: 비율은 알 수 없음").length === 1 && !looseStats(stat, "조사에서 63%").length && !looseStats(`${stat}\n출처: https://example.com/a`, "").length && !looseStats("환불률 10% 이하 유지, 매출의 30%는 광고비", "").length && !looseStats("목표: 수강생 80%가 만족", "").length, looseStats(stat, ""));
check("답 뒤에 글자가 붙어도 숫자를 잘라 읽지 않음", ["50 × 30,000 = 1,500,000원입니다", "50 × 30,000 = 1,500,000원으로", "50 × 30,000원 = 1,500,000원(변동비)", "3 × 0.5 = 1.5배", "10 × 45만 원 = 450만원을", "10 × 45만 = 450 만원을"].every((s) => !bad(s).length),
  ["50 × 30,000 = 1,500,000원입니다", "50 × 30,000 = 1,500,000원으로", "3 × 0.5 = 1.5배", "10 × 45만 = 450 만원을"].map(bad));
check("쉼표 있는 틀린 답은 그대로 찾음", bad("50 × 30,000 = 1,600,000, 그리고").length === 1 && bad("50 × 30,000 = 1,600,000원").length === 1);
console.log(`${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);
