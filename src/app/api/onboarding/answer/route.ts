import { z } from "zod";
import { trOrg } from "@/lib/org/translate";
import { designOrg, MAX_QUESTIONS, nextTurn } from "@/lib/atlas/atlas";
import { requireTenant } from "@/lib/auth";
import { withTenantSteps } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { readGuide } from "@/lib/guide";
import { isMock } from "@/lib/llm";
import { loadOnboarding } from "@/lib/onboarding";

const Body = z.object({ sessionId: z.uuid(), text: z.string().trim().min(1).max(1000) });

// 온보딩 2단계: 아틀라스 질문에 답하기 → 다음 질문, 또는 조직도 제안
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenantSteps(s.tenantId, async (db) => {
      const o = await loadOnboarding(db, b.sessionId);
      if (o.status !== "interviewing") throw new HttpError(409, "이미 조직도가 제안됐어요.");
      const history = [...o.transcript, { role: "user" as const, content: b.text }];
      const guide = await readGuide(db);
      const turn = await nextTurn(db, o.kind, history, guide);
      const asked = history.filter((m) => m.role === "assistant").length;
      if (!turn.ready && asked < MAX_QUESTIONS) {
        history.push({ role: "assistant", content: turn.question });
        await db.query("UPDATE onboarding_sessions SET transcript = $2, updated_at = now() WHERE id = $1", [o.id, JSON.stringify(history)]);
        return { question: turn.question, choices: turn.choices, why: turn.why, pick: turn.pick, asked: asked + 1, org: null, mock: (await isMock(db)) };
      }
      const org = trOrg(await designOrg(db, o.kind, o.name, history, guide));
      await db.query(
        "UPDATE onboarding_sessions SET transcript = $2, proposed_org = $3, status = 'proposed', updated_at = now() WHERE id = $1",
        [o.id, JSON.stringify(history), org]);
      return { question: null, choices: [], org, mock: (await isMock(db)) };
    });
  });
}
