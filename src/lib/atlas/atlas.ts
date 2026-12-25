import type { PoolClient } from "pg";
import { z } from "zod";
import { callJSON, isMock } from "../llm";
import { KINDS } from "../org/kinds";
import { PRESETS } from "../org/presets";
import { OrgSchema, REVIEWER_RE, WORDS, type Kind, type Org } from "../org/types";
import { AskSchema, cleanAsks } from "../guide";
import { bookGuide, type Guide } from "../guide-text";
import { presetFor } from "../org/preset-for";
import { fileBlock } from "../files";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export const MIN_QUESTIONS = 3;
export const MAX_QUESTIONS = 6; // 하네스: 역질문은 시스템이 최대 6번까지만 허용

const interviewSystem = (kind: Kind, g: Guide | null) => `당신은 '아틀라스', AI ${WORDS[kind].org} 조직을 설계하는 인사총괄 봇입니다.
사용자는 AI도, 맡기려는 업무도 잘 모르는 일반인입니다. 일을 제대로 돕는 데 꼭 필요한 정보만 짧은 역질문으로 확인합니다.

확인할 것 (이미 답이 나왔거나 참고 파일에 나온 것은 다시 묻지 않음):
1. 업무 범위: 이 ${WORDS[kind].org}가 실제로 하게 될 일
2. 핵심 목표: 3개월 안에 이루고 싶은 가장 중요한 결과
3. 사람 승인 기준: ${WORDS[kind].boss}가 직접 결재해야 하는 일 (예: 배포, 외부 이메일, 결제, ${PRESETS[kind].escalate_to_human.slice(0, 3).join(", ")})
4. (필요할 때만) 이미 쓰는 도구, 예산, 팀 규모 같은 제약

규칙:
- 질문은 한 번에 하나, 초등학생도 이해할 쉬운 말로, 2문장 이내.
- 일반적인 질문보다 이 분야에서 결과를 가르는 질문을 먼저 합니다. 답이 두루뭉술하면 한 번 더 구체적으로 묻습니다.
- 왜 묻는지(why) 한 문장을 붙이고, 버튼으로 고를 짧은 보기(choices) 3~4개(각 20자 이내)와 잘 모르는 사람에게 추천할 보기 번호(pick, 0부터)를 줍니다.
- 사용자가 모르겠다고 하면 추천한 것으로 정하고 넘어갑니다. 같은 것을 다시 묻지 않습니다.
- 1~3이 모두 파악되면 ready를 true로 하고 question은 빈 문자열, choices는 빈 배열로 둡니다.${g?.summary ? `\n\n## 이 분야를 먼저 살펴본 것\n${g.summary}\n${g.know.map((k) => `- ${k}`).join("\n")}\n\n## 준비한 질문 (이미 답이 나온 것은 빼고, 지금 가장 필요한 것부터)\n${g.asks.map((a) => `- ${a.q}`).join("\n")}` : ""}`;

const designSystem = (kind: Kind) => `당신은 '아틀라스', AI ${WORDS[kind].org}의 팀을 설계하는 인사팀 봇입니다.
인터뷰를 바탕으로 '${WORDS[kind].lead} 1명 + 분야별 ${WORDS[kind].member}' 팀을 설계합니다. (인사팀인 당신 자신은 넣지 않습니다)

설계 원칙:
- ${WORDS[kind].lead}은 딱 1명. ${WORDS[kind].boss}와 대화하며 일을 나누는 역할이고 직접 긴 실무를 하지 않습니다. model_tier는 보통 light.
- ${WORDS[kind].member}은 3~8명. '팀이 맡을 범위'가 적혀 있으면 빠지는 범위가 없게 하되, 가까운 범위는 한 사람이 함께 맡습니다. 적혀 있지 않으면 실제로 필요한 분야만. 일이 많은 분야(예: 개발)는 같은 분야에 2~3명을 둘 수 있고, 그때는 role로 맡는 부분을 나눕니다 (예: 개발 '화면 담당', 개발 '서버 담당').
- 결과물을 확인할 검수 담당(field에 '검수' 또는 '채점') 1명을 꼭 둡니다. 만든 사람과 확인한 사람이 달라야 하기 때문입니다.
- model_tier: 조사·설계·어려운 판단은 reasoning, 만들기(코드·긴 글)는 coding, 정리·요약·짧은 글은 light. reasoning은 꼭 필요한 곳에만.
- escalate_to_human에는 되돌릴 수 없는 결정만 넣습니다. 일상 업무는 self_approve입니다.
- 이름은 부르기 쉬운 2~3글자, 모든 글은 쉬운 말로 씁니다. 이름이 서로 겹치면 안 됩니다.
- 분야 예시: ${KINDS[kind].fields.map((f) => f.field).join(", ")}${kind === "teamwork" ? "\n- 마감이 있는 일이다. 제출물과 평가 기준에서 거꾸로 필요한 분야만 고른다." : ""}`;

const TurnSchema = z.object({
  ready: z.boolean(),
  question: z.string(),
  choices: z.array(z.string()),
  why: AskSchema.shape.why,
  pick: AskSchema.shape.pick,
});
export type Turn = z.infer<typeof TurnSchema>;


const END: Turn = { ready: true, question: "", choices: [], why: "", pick: -1 };
export async function nextTurn(db: PoolClient, kind: Kind, history: ChatMessage[], g: Guide | null = null): Promise<Turn> {
  const asked = history.filter((m) => m.role === "assistant").length;
  if (asked >= MAX_QUESTIONS) return END;
  // 첫 질문은 분야를 살펴볼 때 이미 골라 두었다 (AI를 한 번 덜 부른다). 체험 모드는 준비한 질문을 차례로 묻는다
  const ready = g ?? bookGuide(kind, history[0]?.content ?? "");
  if ((await isMock(db)) || (asked === 0 && g?.by === "ai" && g.asks.length)) {
    const q = ready.asks[asked];
    return q ? { ready: false, question: q.q, choices: q.c, why: q.why, pick: q.pick } : END;
  }
  // 가장 싼 모델(Haiku)로 질문 생성 — 인터뷰는 '단순 정리' 업무
  const { data } = await callJSON({
    db, tier: "light", source: "atlas", messages: history,
    // 대표가 올린 참고 파일이 있으면 읽고, 파일에 이미 나온 것은 다시 묻지 않는다
    system: interviewSystem(kind, g) + (await fileBlock(db, history.map((m) => m.content).join("\n"), [], 6000)).text,
    schema: TurnSchema, maxTokens: 1024, effort: "low",
  });
  if (data.ready && asked < MIN_QUESTIONS && data.question) data.ready = false; // 최소 3번은 묻는다
  if (!data.ready && !data.question) data.ready = true;
  const [a] = cleanAsks([{ q: data.question || "-", why: data.why, c: data.choices, pick: data.pick }], 1);
  return { ...data, choices: a.c, why: a.why, pick: a.pick };
}

/** 조직도 설계: '초기 대형 설계'이므로 최상위 추론 모델(Opus)로 딱 1번만 호출 */
export async function designOrg(db: PoolClient, kind: Kind, orgName: string, history: ChatMessage[], g: Guide | null = null): Promise<Org> {
  let org: Org;
  if ((await isMock(db))) {
    org = presetFor(kind, history[0]?.content ?? "", g?.scope);
  } else {
    const transcript = history.map((m) => `${m.role === "user" ? "사용자" : "아틀라스"}: ${m.content}`).join("\n");
    const { data } = await callJSON({
      db, tier: "reasoning", source: "atlas", system: designSystem(kind) + (g?.summary ? `\n\n## 이 분야를 먼저 살펴본 것 (여기에 맞는 분야의 팀원을 고른다)\n${g.summary}\n${g.know.map((k) => `- ${k}`).join("\n")}` : "") + (await fileBlock(db, transcript, [], 12000)).text,
      messages: [{ role: "user", content: `조직 이름: ${orgName}\n종류: ${KINDS[kind].label} — ${KINDS[kind].who}을 위한 일\n\n인터뷰 기록:\n${transcript}` }],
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
