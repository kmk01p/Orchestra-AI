import { trDeep } from "../i18n";
import { KIND_IDS, KINDS, type KindId, type KindInfo } from "./kinds";
import { z } from "zod";

// 조직 설계서 (v1.0): 팀장은 한 명, 그 밑에 분야별 팀원(개발·마케팅·디자인·검수…)이 있다.
// 대표는 팀장하고만 대화하고, 팀장이 알맞은 팀원에게 일을 나눠 준다.
export const TierSchema = z.enum(["reasoning", "coding", "light"]);
export type Tier = z.infer<typeof TierSchema>;

export const MemberSchema = z.object({
  name: z.string().min(1).max(20).describe("팀원 이름. 부르기 쉬운 2~3글자. 예: 코다"),
  field: z.string().min(1).max(20).describe("분야 한 단어. 예: 개발, 마케팅, 디자인, 리서치, 운영, 검수"),
  role: z.string().min(1).max(200).describe("이 팀원이 하는 일 한 줄. 예: 웹 화면과 서버 기능을 만들어요"),
  model_tier: TierSchema.describe("이 팀원이 쓰는 모델 등급"),
});

export const LeadSchema = z.object({
  name: z.string().min(1).max(20).describe("팀장 이름. 부르기 쉬운 2~3글자. 예: 하나"),
  title: z.string().min(1).max(30).describe("직책. 예: 팀장"),
  mission: z.string().min(1).max(120).describe("팀장이 책임지는 한 문장"),
  model_tier: TierSchema.describe("팀장이 일을 나눌 때 쓰는 모델 등급 (보통 light)"),
});

export const OrgSchema = z.object({
  org_name: z.string().min(1).max(40),
  kind: z.enum(KIND_IDS),
  mission: z.string().max(200).describe("조직 전체의 핵심 목표 한두 문장"),
  lead: LeadSchema,
  members: z.array(MemberSchema).min(2).max(8).describe("분야별 팀원 3~6명. 결과물을 확인할 검수 담당 1명 포함"),
  self_approve: z.array(z.string().max(40)).max(8).describe("팀장이 스스로 끝내도 되는 일상 업무"),
  escalate_to_human: z.array(z.string().max(40)).max(8).describe("반드시 사람이 결재해야 하는 되돌릴 수 없는 결정"),
});

export type Member = z.infer<typeof MemberSchema>;
export type Lead = z.infer<typeof LeadSchema>;
export type Org = z.infer<typeof OrgSchema>;
export type Kind = Org["kind"];

export const TIER_LABEL: Record<Tier, { short: string; long: string }> = trDeep({
  reasoning: { short: "깊이 생각", long: "깊이 생각하는 모델" },
  coding: { short: "만들기", long: "만들기에 강한 모델" },
  light: { short: "가볍고 빠름", long: "가볍고 빠른 모델" },
});

/** 종류마다 쓰는 자리·장소 이름 (읽을 때마다 지금 언어로) */
export const WORDS = new Proxy({} as Record<KindId, KindInfo["words"]>, { get: (_, k) => KINDS[(KIND_IDS as readonly string[]).includes(String(k)) ? (k as KindId) : "company"].words });

/** 검수 담당을 알아보는 규칙 (분야나 하는 일에 이 말이 있으면 검수 담당) */
/** 결과물 검수 전담 (학교의 채점 담당처럼 학생 것을 평가하는 사람보다 먼저 고른다) */
export const CHECKER_RE = /QA|검수|검토|리뷰|품질|review|quality/i;
export const REVIEWER_RE = /QA|검수|리뷰|품질|테스트|평가|채점|review|quality|test|evaluat|grad(e|ing|er)/i;
