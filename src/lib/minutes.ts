import { tx } from "./i18n";

/** 시간 설정에서 고를 수 있는 가장 긴 값: 24시간 */
export const MAX_MINUTES = 1440;
/** 작업 시간 제한의 가장 짧은 값 */
export const MIN_TASK_MINUTES = 10;

/** 분 → "20분", "4시간", "3시간 30분" */
export function minutesText(m: number): string {
  const h = Math.floor(m / 60), r = m % 60;
  return !h ? tx("{0}분", [m]) : r ? tx("{0}시간 {1}분", [h, r]) : tx("{0}시간", [h]);
}
