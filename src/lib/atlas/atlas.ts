import type { PoolClient } from "pg";
import { z } from "zod";
import { callJSON, isMock } from "../llm";
import { PRESETS } from "../org/presets";
import { OrgSchema, REVIEWER_RE, WORDS, type Kind, type Org } from "../org/types";
import { MOCK_Q } from "./mockQuestions";
import { fileBlock } from "../files";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 5; // 하네스: 역질문은 시스템이 최대 5번까지만 허용

const interviewSystem = (kind: Kind) => `당신은 '아틀라스', AI ${WORDS[kind].org} 조직을 설계하는 인사총괄 봇입니다.
사용자는 AI를 잘 모르는 일반인입니다. 조직도를 설계하는 데 꼭 필요한 정보만 짧은 역질문으로 확인합니다.

확인할 것 (이미 답이 나왔거나 참고 파일에 나온 것은 다시 묻지 않음):
1. 업무 범위: 이 ${WORDS[kind].org}가 실제로 하게 될 일
2. 핵심 목표: 3개월 안에 이루고 싶은 가장 중요한 결과
3. 사람 승인 기준: ${WORDS[kind].boss}가 직접 결재해야 하는 일 (예: 배포, 외부 이메일, 결제, ${kind === "university" ? "수료증 발급" : "광고 집행"})
4. (필요할 때만) 이미 쓰는 도구, 예산, 팀 규모 같은 제약

규칙:
- 질문은 한 번에 하나, 초등학생도 이해할 쉬운 말로, 2문장 이내.
- 사용자가 버튼으로 고를 수 있게 짧은 보기(choices) 3~4개를 함께 줍니다. 각 보기는 12자 이내.
- 1~3이 모두 파악되면 ready를 true로 하고 question은 빈 문자열, choices는 빈 배열로 둡니다.`;

const designSystem = (kind: Kind) => `당신은 '아틀라스', AI ${WORDS[kind].org}의 팀을 설계하는 인사팀 봇입니다.
인터뷰를 바탕으로 '${WORDS[kind].lead} 1명 + 분야별 ${WORDS[kind].member}' 팀을 설계합니다. (인사팀인 당신 자신은 넣지 않습니다)

설계 원칙:
- ${WORDS[kind].lead}은 딱 1명. ${WORDS[kind].boss}와 대화하며 일을 나누는 역할이고 직접 긴 실무를 하지 않습니다. model_tier는 보통 light.
- ${WORDS[kind].member}은 3~6명. 이 ${WORDS[kind].org}에 실제로 필요한 분야만. 일이 많은 분야(예: 개발)는 같은 분야에 2~3명을 둘 수 있고, 그때는 role로 맡는 부분을 나눕니다 (예: 개발 '화면 담당', 개발 '서버 담당').
- 결과물을 확인할 검수 담당(field에 '검수' 또는 '채점') 1명을 꼭 둡니다. 만든 사람과 확인한 사람이 달라야 하기 때문입니다.
- model_tier: 조사·설계·어려운 판단은 reasoning, 만들기(코드·긴 글)는 coding, 정리·요약·짧은 글은 light. reasoning은 꼭 필요한 곳에만.
- escalate_to_human에는 되돌릴 수 없는 결정만 넣습니다. 일상 업무는 self_approve입니다.
- 이름은 부르기 쉬운 2~3글자, 모든 글은 쉬운 한국어로 씁니다. 이름이 서로 겹치면 안 됩니다.
${kind === "university" ? "- 분야 예시: 강의, 실습, 상담, 행정, 자료, 채점" : "- 분야 예시: 리서치, 개발, 디자인, 마케팅, 운영, 검수"}`;

const TurnSchema = z.object({
  ready: z.boolean(),
  question: z.string(),
  choices: z.array(z.string()),
});
export type Turn = z.infer<typeof TurnSchema>;


export async function nextTurn(db: PoolClient, kind: Kind, history: ChatMessage[]): Promise<Turn> {
  const asked = history.filter((m) => m.role === "assistant").length;
  if (asked >= MAX_QUESTIONS) return { ready: true, question: "", choices: [] };
  if ((await isMock(db))) {
    const q = MOCK_Q[kind][asked];
    return q ? { ready: false, question: q.q, choices: q.c } : { ready: true, question: "", choices: [] };
  }
  // 가장 싼 모델(Haiku)로 질문 생성 — 인터뷰는 '단순 정리' 업무
  const { data } = await callJSON({
    db, tier: "light", source: "atlas", messages: history,
    // 대표가 올린 참고 파일이 있으면 읽고, 파일에 이미 나온 것은 다시 묻지 않는다
    system: interviewSystem(kind) + (await fileBlock(db, history.map((m) => m.content).join("\n"), [], 6000)).text,
    schema: TurnSchema, maxTokens: 1024, effort: "low",
  });
  if (data.ready && asked < MIN_QUESTIONS && data.question) data.ready = false; // 최소 3번은 묻는다
  if (!data.ready && !data.question) data.ready = true;
  data.choices = data.choices.slice(0, 4);
  return data;
}

/** 조직도 설계: '초기 대형 설계'이므로 최상위 추론 모델(Opus)로 딱 1번만 호출 */
export async function designOrg(db: PoolClient, kind: Kind, orgName: string, history: ChatMessage[]): Promise<Org> {
  let org: Org;
  if ((await isMock(db))) {
    org = structuredClone(PRESETS[kind]);
  } else {
    const transcript = history.map((m) => `${m.role === "user" ? "사용자" : "아틀라스"}: ${m.content}`).join("\n");
    const { data } = await callJSON({
      db, tier: "reasoning", source: "atlas", system: designSystem(kind) + (await fileBlock(db, transcript, [], 12000)).text,
      messages: [{ role: "user", content: `조직 이름: ${orgName}\n종류: ${WORDS[kind].org}\n\n인터뷰 기록:\n${transcript}` }],
      schema: OrgSchema, maxTokens: 12000, effort: "medium",
    });
    org = data;
  }
  org.org_name = orgName;
  org.kind = kind;
  return normalizeOrg(org);
}

/** 무료 모델이 엉성하게 설계해도 규칙을 지키도록 다듬는다: 이름 중복 제거, 팀원 3명 이상, 검수 담당 1명 */
export function normalizeOrg(org: Org): Org {
  const preset = PRESETS[org.kind];
  const seen = new Set<string>(["아틀라스", org.lead.name]);
  org.members = org.members.filter((m) => m.name && !seen.has(m.name) && (seen.add(m.name), true)).slice(0, 8);
  for (const m of preset.members) {
    if (org.members.length >= 3) break;
    if (!seen.has(m.name) && !org.members.some((x) => x.field === m.field)) { org.members.push(structuredClone(m)); seen.add(m.name); }
  }
  if (!org.members.some((m) => REVIEWER_RE.test(`${m.field} ${m.role}`))) {
    const r = preset.members.find((m) => REVIEWER_RE.test(m.field))!;
    org.members.push({ ...structuredClone(r), name: seen.has(r.name) ? `${r.name}2` : r.name });
  }
  return org;
}
