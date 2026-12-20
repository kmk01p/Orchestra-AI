import { trDeep } from "../i18n";
// 업무 레시피: 여러 팀원이 순서대로 이어서 하는 일을 버튼 하나로 맡기기.
// 각 단계는 '맡을 팀원을 찾는 규칙(분야 키워드)'으로 정해서, 팀원 이름을 바꿔도 동작한다.
// 앞 단계가 끝나면 다음 단계가 자동으로 시작되고, 앞 단계 결과물을 참고 자료로 받는다.

export type RecipeStep = { role: RegExp; title: string; brief: string; tier: "reasoning" | "coding" | "light"; approval?: string; approvalSummary?: string };
export type Recipe = { id: string; kind: "company" | "university" | "any"; emoji: string; name: string; desc: string; steps: RecipeStep[] };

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
]);

type BotLite = { id: string; name: string; title: string; is_system: boolean; role?: string; field?: string | null };
/** 지금 팀에서 각 단계를 맡을 팀원 찾기 (분야가 맞는 사람 → 없으면 검수 담당이 아닌 팀원 중 차례대로) */
export function planRecipe(r: Recipe, bots: BotLite[]) {
  const staff = bots.filter((b) => b.role === "member");
  const makers = staff.filter((b) => !/검수|채점|QA/.test(b.field ?? ""));
  const pool = makers.length ? makers : staff;
  return r.steps.map((s, i) => ({ ...s, bot: pool.find((b) => s.role.test(b.field ?? b.title)) ?? pool[i % Math.max(1, pool.length)] ?? null }));
}
export const recipesFor = (kind: "company" | "university") => RECIPES.filter((r) => r.kind === "any" || r.kind === kind);
