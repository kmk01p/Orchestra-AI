// 작업별 모델 라우팅 표 — "일의 난이도에 맞는 직원 배치"
//   reasoning: 초기 대형 설계, 복잡한 버그 → 가장 똑똑하고 비싼 모델
//   coding:    명확한 코드 구현 → 코딩에 강한 중간 가격 모델
//   light:     요약, 정리, 채점, 짧은 질문 → 가장 싼 모델
export type ModelTier = "reasoning" | "coding" | "light";

export const TIER_MODEL: Record<ModelTier, string> = {
  reasoning: "claude-opus-5-5",
  coding: "claude-sonnet-5-5",
  light: "claude-haiku-5-5",
};

// 100만 토큰당 달러 단가 (Anthropic 1st-party 기준, 2026-12 확인). 가격 변경 시 여기만 고치면 된다.
export const PRICING: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4.0, output: 20.0, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2.0, output: 10.0, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** 원가를 '백만분의 1달러(micro-USD)' 정수로 계산 — 소수점 오차 없이 장부에 쓰기 위함 */
export function costUsdMicros(model: string, inputTokens: number, outputTokens: number, cacheReadTokens = 0) {
  const p = PRICING[model] ?? PRICING[TIER_MODEL.reasoning]; // 모르는 모델이면 가장 비싼 값으로 보수적으로
  return Math.ceil(inputTokens * p.input + outputTokens * p.output + cacheReadTokens * p.cacheRead);
}

/** 크레딧 잔액이 부족하면 한 단계씩 싼 모델로 자동 강등 (적자 방어) */
export const DOWNGRADE_THRESHOLD: Record<ModelTier, number> = {
  reasoning: 500, // 잔액 500 크레딧($0.50) 미만이면 opus 대신 sonnet
  coding: 100,
  light: 5,
};

export function pickTier(wanted: ModelTier, balanceCredits: number, autoDowngrade: boolean): ModelTier | null {
  const order: ModelTier[] = ["reasoning", "coding", "light"];
  for (let i = order.indexOf(wanted); i < order.length; i++) {
    const tier = order[i];
    if (balanceCredits >= DOWNGRADE_THRESHOLD[tier]) return tier;
    if (!autoDowngrade) return null;
  }
  return null; // 가장 싼 모델도 못 돌릴 만큼 잔액 부족
}
