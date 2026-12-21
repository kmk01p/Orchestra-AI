import { tx } from "../i18n";

/** 체험 모드: AI 없이 앞부분 줄을 뽑아 보여 준다 */
export function mockSummary(text: string) {
  const lines = text.split("\n").map((l) => l.replace(/\t+/g, " · ").trim()).filter((l) => l.length > 3);
  return `${tx("체험 모드라서 AI 요약 대신 앞부분의 주요 줄을 뽑았어요. 무료 AI를 연결하면 진짜로 요약해요.")}\n\n## ${tx("핵심")}\n${lines.slice(0, 6).map((l) => `- ${l.slice(0, 140)}`).join("\n")}\n\n${tx("모두 {0}줄, {1}자예요.", [lines.length.toLocaleString(), text.length.toLocaleString()])}`;
}
