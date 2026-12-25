import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { enqueue } from "@/lib/engine/queue";
import { readGuide, saveGuide } from "@/lib/guide";
import { bookGuide } from "@/lib/guide-text";
import { loadOnboarding } from "@/lib/onboarding";
import { applyOrg } from "@/lib/org/apply";
import { RulesSchema } from "@/lib/org/rules";
import { OrgSchema } from "@/lib/org/types";

const Body = z.object({ sessionId: z.uuid(), org: OrgSchema, rules: RulesSchema.optional() });

// 온보딩 마지막: 사용자가 고친 팀을 확정 → 규칙·SOUL.md 생성, 팀장·팀원 채용, 출근!
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    const names = [b.org.lead.name, ...b.org.members.map((m) => m.name)].map((n) => n.trim());
    if (new Set(names).size !== names.length || names.includes("아틀라스")) throw new HttpError(400, "팀장과 팀원 이름이 서로 겹치지 않게 해 주세요.");
    return withTenant(s.tenantId, async (db) => {
      const o = await loadOnboarding(db, b.sessionId);
      if (o.status !== "proposed") throw new HttpError(409, "확정할 조직도가 없어요.");
      await applyOrg(db, s.tenantId, { ...b.org, kind: o.kind }, b.rules);
      await db.query("UPDATE onboarding_sessions SET proposed_org = $2, status = 'approved', updated_at = now() WHERE id = $1", [o.id, b.org]);
      // 처음에 답한 것을 길잡이에 적어 두고(팀 모두가 본다), 팀장이 할 일을 순서대로 제안하게 한다
      const qa = o.transcript.slice(1).reduce<string[]>((out, m, i, all) => (m.role === "user" && all[i - 1] ? [...out, `- ${all[i - 1].content} → ${m.content}`] : out), []).join("\n").slice(0, 1500);
      await saveGuide(db, { ...((await readGuide(db)) ?? bookGuide(o.kind, o.transcript[0]?.content ?? "")), answers: qa || undefined });
      await db.query(`DELETE FROM suggestions`);
      // 새 팀에 맞는 점검 항목과 숫자를 다시 채운다. 이미 표시했거나 목표를 정한 것은 남긴다
      await db.query(`DELETE FROM checks WHERE state = 'open'`);
      await db.query(`DELETE FROM metrics m WHERE target IS NULL AND NOT EXISTS (SELECT 1 FROM metric_entries e WHERE e.metric_id = m.id)`);
      await enqueue(db, s.tenantId, "guide.plan", {}, 2);
      return { ok: true };
    });
  });
}
