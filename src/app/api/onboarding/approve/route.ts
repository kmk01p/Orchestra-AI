import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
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
      return { ok: true };
    });
  });
}
