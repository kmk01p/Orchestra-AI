import { z } from "zod";
import { nextTurn, type ChatMessage } from "@/lib/atlas/atlas";
import { requireUser } from "@/lib/auth";
import { withTenantSteps } from "@/lib/db";
import { firstWorkspace } from "@/lib/projects";
import { body, handle } from "@/lib/http";
import { AREAS } from "@/lib/org/areas";
import { pickLines, saveGuide, scanGuide } from "@/lib/guide";
import { isMock } from "@/lib/llm";
import { KIND_IDS, KINDS } from "@/lib/org/kinds";

const Body = z.object({
  kind: z.enum(KIND_IDS),
  name: z.string().trim().min(1).max(40),
  goal: z.string().trim().min(2).max(1500),
  /** 고른 분야(직접 적은 것도 됨)와 팀이 맡을 범위 */
  field: z.string().trim().max(60).optional(),
  scope: z.array(z.string().max(20)).max(30).optional(),
});

// 온보딩 1단계: 회사/학교 종류 + 이름 + 하고 싶은 일 → 워크스페이스 생성 + 아틀라스 첫 질문
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireUser();
    const b = await body(req, Body);
    let tenantId = s.tenantId;
    if (!tenantId) {
      tenantId = await firstWorkspace(s, b.name, b.kind);
    }
    return withTenantSteps(tenantId, async (db) => {
      await db.query("UPDATE tenants SET name = $1, kind = $2, goal = $3", [b.name, b.kind, b.goal]);
      await db.query("UPDATE onboarding_sessions SET status = 'abandoned' WHERE status IN ('interviewing','proposed')");
      const picked = { field: b.field || undefined, scope: b.scope?.length ? AREAS[b.kind].map((a) => a.id).filter((id) => b.scope!.includes(id)) : undefined };
      const history: ChatMessage[] = [{ role: "user", content: `종류: ${KINDS[b.kind].label} (${KINDS[b.kind].who})\n이름: ${b.name}\n목표: ${b.goal}${pickLines(b.kind, picked)}` }];
      // 사용자가 잘 몰라도 되도록, 그 분야를 먼저 살펴보고 무엇을 물을지 정한다
      const guide = await scanGuide(db, b.kind, b.name, b.goal, picked);
      await saveGuide(db, guide);
      const turn = await nextTurn(db, b.kind, history, guide);
      history.push({ role: "assistant", content: turn.question });
      const r = await db.query<{ id: string }>(
        `INSERT INTO onboarding_sessions (tenant_id, transcript) VALUES ($1, $2) RETURNING id`, [tenantId, JSON.stringify(history)]);
      return { sessionId: r.rows[0].id, question: turn.question, choices: turn.choices, why: turn.why, pick: turn.pick, summary: guide.summary, asked: 1, mock: (await isMock(db)) };
    });
  });
}
