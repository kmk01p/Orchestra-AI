import { trDeep } from "../i18n";
import type { Kind } from "./types";
// 업무 레시피: 여러 팀원이 순서대로 이어서 하는 일을 버튼 하나로 맡기기.
// 각 단계는 '맡을 팀원을 찾는 규칙(분야 키워드)'으로 정해서, 팀원 이름을 바꿔도 동작한다.
// 앞 단계가 끝나면 다음 단계가 자동으로 시작되고, 앞 단계 결과물을 참고 자료로 받는다.

export type RecipeStep = { role: RegExp; title: string; brief: string; tier: "reasoning" | "coding" | "light"; approval?: string; approvalSummary?: string };
export type Recipe = { id: string; kind: Kind | "any"; emoji: string; name: string; desc: string; steps: RecipeStep[] };

export const RECIPES: Recipe[] = trDeep([
  {
    id: "blog", kind: "any", emoji: "✍️", name: "블로그 글 한 편", desc: "조사 → 초안 → 검수까지 이어서",
    steps: [
      { role: /기획|리서치|연구|자료/, title: "블로그 주제·자료 조사", tier: "reasoning", brief: "목표: 독자가 궁금해할 주제 3개와 근거 자료를 조사\n완료 기준: 추천 주제 1개 + 핵심 자료 5개 + 개요" },
      { role: /마케팅|디자인|홍보|교수|강의/, title: "블로그 글 초안 쓰기", tier: "light", brief: "목표: 앞 단계 조사 결과로 1,500자 블로그 글 초안\n완료 기준: 제목, 도입, 본문 3단락, 마무리 행동 유도" },
    ],
  },
  {
    id: "launch", kind: "company", emoji: "🚀", name: "새 기능 출시", desc: "기획서 → 구현 → 출시 안내 (배포·발송은 결재)",
    steps: [
      { role: /기획|리서치/, title: "새 기능 기획서", tier: "reasoning", brief: "목표: 고객 문제와 해결할 기능을 한 장 기획서로\n완료 기준: 문제, 대상 고객, 핵심 기능 3개, 성공 지표" },
      { role: /개발|제작/, title: "새 기능 구현", tier: "coding", brief: "목표: 기획서의 핵심 기능 구현 계획과 코드 초안\n완료 기준: 변경 파일 목록, 핵심 코드, 테스트 방법", approval: "production_deploy", approvalSummary: "새 기능을 서비스에 공개(배포)하기" },
      { role: /마케팅|디자인|홍보/, title: "출시 안내 메일", tier: "light", brief: "목표: 기존 고객에게 보낼 출시 안내 메일\n완료 기준: 제목 3안, 본문, 행동 버튼 문구", approval: "external_email", approvalSummary: "출시 안내 메일을 고객에게 보내기" },
    ],
  },
  {
    id: "weekly", kind: "company", emoji: "📊", name: "주간 보고서", desc: "지난주 정리 → 다음 주 계획",
    steps: [
      { role: /운영|비서|리서치|기획/, title: "지난주 업무 정리", tier: "light", brief: "목표: 지난주 완료·진행·막힌 일을 한눈에\n완료 기준: 표 1개 + 한 줄 요약" },
      { role: /기획|리서치|운영/, title: "다음 주 계획 세우기", tier: "reasoning", brief: "목표: 앞 단계 정리를 보고 다음 주 우선순위 3개\n완료 기준: 우선순위, 담당 팀원, 예상 기간" },
    ],
  },
  {
    id: "course", kind: "university", emoji: "📚", name: "새 강의 만들기", desc: "강의안 → 실습 문제 → 수료 기준",
    steps: [
      { role: /교수|강의/, title: "1주차 강의안", tier: "reasoning", brief: "목표: 1주차 90분 강의안\n완료 기준: 학습 목표, 진행 순서, 예시 3개" },
      { role: /조교|TA|실습/, title: "1주차 실습 문제", tier: "light", brief: "목표: 앞 강의안에 맞춘 실습 문제 5개와 채점 기준\n완료 기준: 문제, 정답 예시, 채점표" },
      { role: /행정|학사/, title: "수료 기준 정리", tier: "light", brief: "목표: 이 강의의 수료 기준과 수료증 발급 조건\n완료 기준: 출석·과제·점수 기준표", approval: "certificate_issue", approvalSummary: "수료 기준을 확정하고 수료증 발급 시작하기" },
    ],
  },
  {
    id: "admission", kind: "university", emoji: "📮", name: "신입생 모집", desc: "다른 학교 조사 → 모집 안내 메일",
    steps: [
      { role: /자료|연구|강의/, title: "비슷한 학교 조사", tier: "reasoning", brief: "목표: 비슷한 교육 과정 3곳의 가격·기간·장점 비교\n완료 기준: 비교표와 우리 학교 강점 3개" },
      { role: /행정|입학/, title: "모집 안내 메일", tier: "light", brief: "목표: 앞 조사로 예비 학생에게 보낼 모집 안내\n완료 기준: 제목, 본문, 신청 방법", approval: "external_email", approvalSummary: "모집 안내 메일을 예비 학생에게 보내기" },
    ],
  },
  {
    id: "report", kind: "teamwork", emoji: "📄", name: "보고서와 발표 자료", desc: "자료 조사 → 보고서 → 발표 자료와 대본",
    steps: [
      { role: /리서치|조사|데이터|research|data/i, title: "주제 자료 조사", tier: "reasoning", brief: "목표: 주제에 맞는 믿을 만한 자료를 모으고 보고서 목차 짜기\n완료 기준: 출처가 있는 자료 8개, 자료마다 핵심 2줄, 목차와 장별 주장" },
      { role: /작성|글|writ/i, title: "보고서 본문 쓰기", tier: "coding", brief: "목표: 앞 단계 목차와 자료로 보고서 본문 쓰기\n완료 기준: 서론·본론·결론, 주장마다 근거와 출처, 확인 못 한 내용은 [확인 필요]로 표시" },
      { role: /발표|디자인|present|slide|design/i, title: "발표 자료와 대본", tier: "light", brief: "목표: 앞 단계 보고서로 10분 발표 자료와 대본 만들기\n완료 기준: 화면 12개(핵심 문장 1개씩), 화면별 대본, 예상 질문 5개와 답" },
    ],
  },
  {
    id: "episode", kind: "studio", emoji: "🎬", name: "영상 한 편 준비", desc: "소재 조사 → 대본 → 제목·썸네일·설명란",
    steps: [
      { role: /기획|리서치|plan|research/i, title: "영상 소재 정하기", tier: "reasoning", brief: "목표: 채널에 맞는 소재 3개를 비교하고 하나 고르기\n완료 기준: 소재별 볼 사람과 볼 이유, 비슷한 영상과 다른 점, 추천 1개와 이유" },
      { role: /대본|글|작가|script|writ/i, title: "영상 대본 쓰기", tier: "coding", brief: "목표: 고른 소재로 8분 영상 대본 쓰기\n완료 기준: 첫 15초, 본문 3부분, 마무리, 말할 내용·장면·자막 표" },
      { role: /디자인|운영|편집|design|channel|edit/i, title: "제목·썸네일·설명란", tier: "light", brief: "목표: 앞 대본에 맞는 올리기 준비물 만들기\n완료 기준: 제목 5개, 썸네일 문구 3개(10자 이내), 설명란, 태그 10개" },
    ],
  },
  {
    id: "event", kind: "community", emoji: "🎪", name: "행사 한 번 준비", desc: "행사 계획 → 모집 글 → 당일 진행표",
    steps: [
      { role: /기획|plan/i, title: "행사 계획서", tier: "reasoning", brief: "목표: 참가자에게 맞는 행사 순서와 예산 짜기\n완료 기준: 목적, 시간표, 준비물, 예산표, 비 올 때 대안" },
      { role: /홍보|소통|promo|outreach|communicat/i, title: "참가자 모집 글", tier: "light", brief: "목표: 앞 계획으로 모집 글과 안내 메시지 쓰기\n완료 기준: 모집 글 1개, 짧은 버전 2개, 신청 뒤 보낼 안내, 자주 묻는 질문 5개", approval: "external_email", approvalSummary: "모집 글을 회원과 참가자에게 보내기" },
      { role: /운영|진행|총무|operat|host|treasur/i, title: "당일 진행표", tier: "light", brief: "목표: 행사 당일 봉사자가 보고 따라 할 진행표\n완료 기준: 10분 단위 할 일, 맡은 사람, 문제가 생겼을 때 할 일" },
    ],
  },
  {
    id: "trip", kind: "personal", emoji: "🧳", name: "여행 계획 한 번에", desc: "후보 비교 → 하루 일정표와 예산",
    steps: [
      { role: /리서치|조사|정보|research/i, title: "여행지·숙소 비교", tier: "reasoning", brief: "목표: 내 예산과 날짜에 맞는 후보 3곳 비교\n완료 기준: 비용·이동 시간·날씨 비교표, 추천 1곳과 이유, 가격을 확인한 날짜" },
      { role: /일정|비서|계획|schedul|plan|assist/i, title: "하루 일정표와 예산", tier: "light", brief: "목표: 고른 곳의 날짜별 일정표와 예산 짜기\n완료 기준: 오전·오후·저녁 일정, 이동 방법, 하루 예산, 미리 예약할 것, 비 올 때 대안" },
    ],
  },
]);

type BotLite = { id: string; name: string; title: string; is_system: boolean; role?: string; field?: string | null };
/** 지금 팀에서 각 단계를 맡을 팀원 찾기 (분야가 맞는 사람 → 없으면 검수 담당이 아닌 팀원 중 차례대로) */
export function planRecipe(r: Recipe, bots: BotLite[]) {
  const staff = bots.filter((b) => b.role === "member");
  const makers = staff.filter((b) => !/검수|채점|QA/.test(b.field ?? ""));
  const pool = makers.length ? makers : staff;
  return r.steps.map((s, i) => ({ ...s, bot: pool.find((b) => s.role.test(b.field ?? b.title)) ?? pool[i % Math.max(1, pool.length)] ?? null }));
}
export const recipesFor = (kind: Kind) => RECIPES.filter((r) => r.kind === "any" || r.kind === kind);
