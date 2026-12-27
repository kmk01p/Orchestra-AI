/** 도구에 넣을 값 미리 맞춰 보기 (AI에게 묻지 않고 앱이 확인한다). 순수 함수 */
import { z } from "zod";
import type { PluginTool } from "./types";

/** 맞으면 빈 글자, 틀리면 까닭. 설명서(JSON Schema)를 읽을 수 없으면 막지 않는다: 그때는 도구가 직접 확인한다 */
export function fits(t: Pick<PluginTool, "schema">, args: Record<string, unknown>): string {
  let check: z.ZodType;
  try { check = z.fromJSONSchema(t.schema as Parameters<typeof z.fromJSONSchema>[0]); } catch { return ""; }
  let r: ReturnType<typeof check.safeParse>;
  try { r = check.safeParse(args); } catch { return ""; }
  return r.success ? "" : r.error.issues.slice(0, 4).map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ").slice(0, 400);
}

const words = (s: string) => new Set(s.toLowerCase().replace(/([a-z])([A-Z])/g, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
/** 도구가 많으면 이 일과 말이 겹치는 것부터 n개만 보여 준다: 고를 것이 적을수록 작은 모델이 덜 틀린다. 원래 순서는 지킨다 */
export function trimTools<T extends Pick<PluginTool, "name" | "description">>(tools: T[], ask: string, n: number): T[] {
  if (tools.length <= n) return tools;
  const a = words(ask), basic = /^(search|find|query|get|read|fetch|list|create|add|update|write)/i;
  const score = (t: T) => [...words(`${t.name.replace(/[_-]/g, " ")} ${t.description}`)].filter((w) => a.has(w)).length * 2 + (basic.test(t.name) ? 1 : 0);
  const keep = new Set([...tools].map((t, i) => ({ t, i, s: score(t) })).sort((x, y) => y.s - x.s || x.i - y.i).slice(0, n).map((x) => x.t));
  return tools.filter((t) => keep.has(t));
}
