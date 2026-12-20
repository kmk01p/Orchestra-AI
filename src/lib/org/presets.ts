import type { Org } from "./types";

// 가입하자마자 원클릭으로 불러오는 표준 팀 (AI 호출 없음 → 비용 0원)
export const PRESETS: Record<"company" | "university", Org> = {
  company: {
    org_name: "나의 AI 회사",
    kind: "company",
    mission: "대표의 아이디어를 빠르게 제품과 콘텐츠로 만들어 첫 고객을 모은다.",
    lead: { name: "하나", title: "팀장", mission: "대표의 요청을 정리해 알맞은 팀원에게 나눠 주고, 결과를 확인해 보고한다.", model_tier: "light" },
    members: [
      { name: "서치", field: "리서치", role: "시장·경쟁사 조사와 기획서를 써요", model_tier: "reasoning" },
      { name: "코다", field: "개발", role: "웹 화면과 서버 기능을 만들고 버그를 고쳐요", model_tier: "coding" },
      { name: "픽셀", field: "디자인", role: "화면 구성과 디자인 방향을 제안해요", model_tier: "light" },
      { name: "카피", field: "마케팅", role: "광고 문구, SNS 글, 뉴스레터를 써요", model_tier: "light" },
      { name: "모아", field: "검수", role: "다른 팀원의 결과물을 꼼꼼히 확인해요", model_tier: "coding" },
    ],
    self_approve: ["파일 수정", "자료 조사", "로컬 테스트", "초안 작성"],
    escalate_to_human: ["최종 코드 머지", "서비스 배포", "외부 이메일·광고 발송", "결제", "팀원 내보내기"],
  },
  university: {
    org_name: "나의 AI 캠퍼스",
    kind: "university",
    mission: "강사의 강의를 AI 교직원이 운영해 수강생이 끝까지 배우고 수료하게 한다.",
    lead: { name: "아리아", title: "학과장", mission: "총장의 요청을 정리해 알맞은 교수진에게 나눠 주고, 수업 품질을 책임진다.", model_tier: "light" },
    members: [
      { name: "테오", field: "강의", role: "주차별 커리큘럼과 강의안을 만들어요", model_tier: "reasoning" },
      { name: "쿼카", field: "실습", role: "실습 문제와 과제를 내요", model_tier: "light" },
      { name: "코라", field: "상담", role: "학생 질문에 답하고 학습을 코칭해요", model_tier: "light" },
      { name: "미라", field: "행정", role: "입학 안내와 공지, 수료증 준비를 해요", model_tier: "light" },
      { name: "스코어", field: "채점", role: "과제를 공정하게 채점하고 결과물을 확인해요", model_tier: "coding" },
    ],
    self_approve: ["강의안 초안 수정", "자료 조사", "퀴즈 초안", "피드백 초안"],
    escalate_to_human: ["수료증 발급", "학생 대상 이메일 발송", "수강료 결제·환불", "교수진 내보내기"],
  },
};
