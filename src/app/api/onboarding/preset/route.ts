import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle } from "@/lib/http";
import { loadOnboarding } from "@/lib/onboarding";
import { readGuide } from "@/lib/guide";
import { presetFor } from "@/lib/org/preset-for";
import { trOrg } from "@/lib/org/translate";

const Body = z.object({ sessionId: z.uuid() });

// 인터뷰를 건너뛰고 검증된 표준 조직도(템플릿)를 바로 불러오기 — AI 호출 없음, 비용 0원
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      const o = await loadOnboarding(db, b.sessionId);
      const org = { ...trOrg(presetFor(o.kind, o.transcript[0]?.content ?? "", (await readGuide(db))?.scope)), org_name: o.name };
      await db.query("UPDATE onboarding_sessions SET proposed_org = $2, status = 'proposed', updated_at = now() WHERE id = $1", [o.id, org]);
      return { org };
    });
  });
}
