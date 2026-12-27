import { z } from "zod";
import { MAX_MINUTES, MIN_TASK_MINUTES } from "../minutes";

/** 대표가 고칠 수 있는 규칙 (처음 만들 때 4단계 '확정'과 더 보기 › 비용·안전에서 같이 쓴다) */
export const APPROVAL_KINDS = ["production_deploy", "code_merge", "external_email", "payment", "certificate_issue"] as const;
export const RulesSchema = z.object({
  max_round_trips: z.number().int().min(1).max(5),
  session_token_budget: z.number().int().min(30_000).max(200_000),
  auto_offduty_minutes: z.number().int().min(5).max(MAX_MINUTES).nullable(),
  task_minutes: z.number().int().min(MIN_TASK_MINUTES).max(MAX_MINUTES).nullable(),
  daily_call_cap: z.number().int().min(10).max(100_000).nullable(),
  approval_kinds: z.array(z.enum(APPROVAL_KINDS)),
  custom_rules: z.array(z.string().trim().min(1).max(200)).max(10),
});
export type Rules = z.infer<typeof RulesSchema>;
export const DEFAULT_RULES: Rules = { max_round_trips: 3, session_token_budget: 60_000, auto_offduty_minutes: 20, task_minutes: null, daily_call_cap: 300, approval_kinds: [...APPROVAL_KINDS], custom_rules: [] };
