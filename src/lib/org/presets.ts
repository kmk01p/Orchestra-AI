import type { KindId } from "./kinds";
import type { Org } from "./types";

// 원클릭으로 불러오는 종류별 표준 팀 (AI 호출 없음 → 비용 0원)
export const PRESETS: Record<KindId, Org> = {
  company: {
    org_name: "나의 AI 회사",
    kind: "company",
    mission: "대표의 아이디어를 빠르게 제품과 콘텐츠로 만들어 첫 고객을 모은다.",
    lead: {
      name: "하나",
      title: "팀장",
      mission: "대표의 요청을 정리해 알맞은 팀원에게 나눠 주고, 결과를 확인해 보고한다.",
      model_tier: "light"
    },
    members: [
      {
        name: "서치",
        field: "리서치",
        role: "시장·경쟁사 조사와 기획서를 써요",
        model_tier: "reasoning"
      },
      {
        name: "코다",
        field: "개발",
        role: "웹 화면과 서버 기능을 만들고 버그를 고쳐요",
        model_tier: "coding"
      },
      {
        name: "픽셀",
        field: "디자인",
        role: "화면 구성과 디자인 방향을 제안해요",
        model_tier: "light"
      },
      {
        name: "카피",
        field: "마케팅",
        role: "광고 문구, SNS 글, 뉴스레터를 써요",
        model_tier: "light"
      },
      {
        name: "모아",
        field: "검수",
        role: "다른 팀원의 결과물을 꼼꼼히 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "파일 수정",
      "자료 조사",
      "로컬 테스트",
      "초안 작성"
    ],
    escalate_to_human: [
      "최종 코드 머지",
      "서비스 배포",
      "외부 이메일·광고 발송",
      "결제",
      "팀원 내보내기"
    ]
  },
  university: {
    org_name: "나의 AI 캠퍼스",
    kind: "university",
    mission: "강사의 강의를 AI 교직원이 운영해 수강생이 끝까지 배우고 수료하게 한다.",
    lead: {
      name: "아리아",
      title: "학과장",
      mission: "총장의 요청을 정리해 알맞은 교수진에게 나눠 주고, 수업 품질을 책임진다.",
      model_tier: "light"
    },
    members: [
      {
        name: "테오",
        field: "강의",
        role: "주차별 커리큘럼과 강의안을 만들어요",
        model_tier: "reasoning"
      },
      {
        name: "쿼카",
        field: "실습",
        role: "실습 문제와 과제를 내요",
        model_tier: "light"
      },
      {
        name: "코라",
        field: "상담",
        role: "학생 질문에 답하고 학습을 코칭해요",
        model_tier: "light"
      },
      {
        name: "미라",
        field: "행정",
        role: "입학 안내와 공지, 수료증 준비를 해요",
        model_tier: "light"
      },
      {
        name: "스코어",
        field: "채점",
        role: "과제를 공정하게 채점하고 결과물을 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "강의안 초안 수정",
      "자료 조사",
      "퀴즈 초안",
      "피드백 초안"
    ],
    escalate_to_human: [
      "수료증 발급",
      "학생 대상 이메일 발송",
      "수강료 결제·환불",
      "교수진 내보내기"
    ]
  },
  teamwork: {
    org_name: "나의 팀플",
    kind: "teamwork",
    mission: "마감 전에 평가 기준에 맞는 제출물을 완성한다.",
    lead: {
      name: "다인",
      title: "진행 매니저",
      mission: "마감에서 거꾸로 일정을 짜고, 조원에게 나눠 맡겨 제출물을 하나로 모은다.",
      model_tier: "light"
    },
    members: [
      {
        name: "서치",
        field: "리서치",
        role: "믿을 만한 자료와 통계를 찾아 출처와 함께 정리해요",
        model_tier: "reasoning"
      },
      {
        name: "글봄",
        field: "작성",
        role: "목차에 맞춰 보고서 본문을 써요",
        model_tier: "coding"
      },
      {
        name: "슬라",
        field: "발표",
        role: "발표 자료와 대본, 예상 질문을 만들어요",
        model_tier: "light"
      },
      {
        name: "모아",
        field: "검수",
        role: "평가 기준과 출처, 맞춤법을 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "자료 조사",
      "목차 수정",
      "초안 작성",
      "발표 자료 수정"
    ],
    escalate_to_human: [
      "최종 제출",
      "외부에 연락하기",
      "비용 쓰기",
      "주제 바꾸기"
    ]
  },
  studio: {
    org_name: "나의 스튜디오",
    kind: "studio",
    mission: "보는 사람이 다시 찾아올 콘텐츠를 약속한 날짜에 꾸준히 발행한다.",
    lead: {
      name: "유나",
      title: "프로듀서",
      mission: "소재를 고르고 제작진에게 나눠 맡겨, 발행 날짜를 지킨다.",
      model_tier: "light"
    },
    members: [
      {
        name: "소담",
        field: "기획",
        role: "보는 사람이 궁금해할 소재를 찾고 순서를 짜요",
        model_tier: "reasoning"
      },
      {
        name: "대사",
        field: "대본",
        role: "영상 대본, 글, 이야기를 써요",
        model_tier: "coding"
      },
      {
        name: "픽셀",
        field: "디자인",
        role: "썸네일과 표지, 카드 시안을 만들어요",
        model_tier: "light"
      },
      {
        name: "알리",
        field: "채널 운영",
        role: "제목과 설명을 쓰고 댓글 답장을 준비해요",
        model_tier: "light"
      },
      {
        name: "모아",
        field: "검수",
        role: "사실, 저작권, 오해할 표현을 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "소재 조사",
      "대본 초안",
      "제목 후보",
      "자막 수정"
    ],
    escalate_to_human: [
      "콘텐츠 발행",
      "협찬·광고 계약",
      "외부 이메일 보내기",
      "결제"
    ]
  },
  community: {
    org_name: "나의 모임",
    kind: "community",
    mission: "회원과 참가자가 편하게 모이고 다시 오고 싶은 모임을 만든다.",
    lead: {
      name: "가온",
      title: "사무국장",
      mission: "모임장의 요청을 정리해 운영진에게 나눠 주고, 준비가 빠지지 않게 챙긴다.",
      model_tier: "light"
    },
    members: [
      {
        name: "이음",
        field: "기획",
        role: "모임과 행사 내용, 순서를 짜요",
        model_tier: "reasoning"
      },
      {
        name: "알리",
        field: "홍보",
        role: "모집 글과 안내문, 포스터 문구를 써요",
        model_tier: "light"
      },
      {
        name: "챙김",
        field: "운영",
        role: "신청, 준비물, 당일 역할을 챙겨요",
        model_tier: "light"
      },
      {
        name: "셈이",
        field: "회계",
        role: "예산과 회비를 표로 정리해요",
        model_tier: "reasoning"
      },
      {
        name: "모아",
        field: "검수",
        role: "빠진 준비, 안전, 안내 내용을 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "진행표 초안",
      "자료 조사",
      "모집 글 초안",
      "예산표 정리"
    ],
    escalate_to_human: [
      "참가자에게 메일 보내기",
      "장소 계약",
      "비용 쓰기",
      "회원 내보내기"
    ]
  },
  personal: {
    org_name: "나의 비서팀",
    kind: "personal",
    mission: "내 목표를 작은 할 일로 나누고, 꾸준히 해낼 수 있게 돕는다.",
    lead: {
      name: "새봄",
      title: "수석 비서",
      mission: "부탁을 정리해 알맞은 비서에게 나눠 주고, 결정이 필요한 것만 물어본다.",
      model_tier: "light"
    },
    members: [
      {
        name: "배움",
        field: "학습 코치",
        role: "공부 계획과 연습 문제, 복습 순서를 만들어요",
        model_tier: "reasoning"
      },
      {
        name: "서치",
        field: "정보 찾기",
        role: "정보를 찾아 표로 비교하고 출처를 남겨요",
        model_tier: "reasoning"
      },
      {
        name: "하루",
        field: "일정",
        role: "할 일과 일정, 준비물을 정리해요",
        model_tier: "light"
      },
      {
        name: "글봄",
        field: "문서",
        role: "이력서, 신청서, 메일 초안을 써요",
        model_tier: "coding"
      },
      {
        name: "모아",
        field: "검수",
        role: "틀린 정보, 빠진 것, 과장된 표현을 확인해요",
        model_tier: "coding"
      }
    ],
    self_approve: [
      "자료 조사",
      "일정 정리",
      "초안 작성",
      "비교표 만들기"
    ],
    escalate_to_human: [
      "결제·예약",
      "메일 보내기",
      "서류 제출",
      "개인정보 공유"
    ]
  }
};
