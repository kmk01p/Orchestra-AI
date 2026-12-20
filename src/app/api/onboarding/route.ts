import { z } from "zod";
import { nextTurn, type ChatMessage } from "@/lib/atlas/atlas";
import { requireUser } from "@/lib/auth";
import { pool, withTenant } from "@/lib/db";
import { body, handle } from "@/lib/http";
import { isMock } from "@/lib/llm";

const Body = z.object({
  kind: z.enum(["company", "university"]),
  name: z.string().trim().min(1).max(40),
  goal: z.string().trim().min(2).max(500),
});

// 온보딩 1단계: 회사/학교 종류 + 이름 + 하고 싶은 일 → 워크스페이스 생성 + 아틀라스 첫 질문
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireUser();
    const b = await body(req, Body);
    let tenantId = s.tenantId;
    if (!tenantId) {
      tenantId = (await pool.query("SELECT create_workspace($1,$2,$3) AS id", [s.tokenHash, b.name, b.kind])).rows[0].id as string;
    }
    return withTenant(tenantId, async (db) => {
      await db.query("UPDATE tenants SET name = $1, kind = $2", [b.name, b.kind]);
      await db.query("UPDATE onboarding_sessions SET status = 'abandoned' WHERE status IN ('interviewing','proposed')");
      const history: ChatMessage[] = [{ role: "user", content: `${b.kind === "university" ? "학교" : "회사"} 이름: ${b.name}\n만들고 싶은 것: ${b.goal}` }];
      const turn = await nextTurn(db, b.kind, history);
      history.push({ role: "assistant", content: turn.question });
      const r = await db.query<{ id: string }>(
        `INSERT INTO onboarding_sessions (tenant_id, transcript) VALUES ($1, $2) RETURNING id`, [tenantId, JSON.stringify(history)]);
      return { sessionId: r.rows[0].id, question: turn.question, choices: turn.choices, asked: 1, mock: (await isMock(db)) };
    });
  });
}
