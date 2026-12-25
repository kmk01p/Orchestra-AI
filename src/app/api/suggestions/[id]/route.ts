import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { getLead } from "@/lib/engine/office";
import { listSuggestions, startStep } from "@/lib/guide";
import { body, handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ text: z.string().trim().min(1).max(4000).optional() });
const check = (id: string) => { if (!z.uuid().safeParse(id).success) throw new HttpError(404, "제안을 찾을 수 없어요."); };

// 제안대로 맡기기 (text가 있으면 고쳐 쓴 글로)
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    check(id);
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      await db.query(`SELECT id FROM suggestions WHERE id = $1 FOR UPDATE`, [id]); // 두 번 눌러도 한 번만
      const sug = (await listSuggestions(db)).find((x) => x.id === id);
      if (!sug) throw new HttpError(404, "제안을 찾을 수 없어요.");
      if (sug.state === "doing") throw new HttpError(409, "이미 하고 있는 일이에요.");
      const lead = await getLead(db);
      if (!lead) throw new HttpError(404, "팀장이 없어요.");
      await startStep(db, s.tenantId, lead.id, sug, b.text);
      return { ok: true };
    });
  });
}

// 필요 없는 제안 숨기기
export async function DELETE(_req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    check(id);
    return withTenant(s.tenantId, async (db) => {
      if (!(await db.query(`UPDATE suggestions SET hidden = true WHERE id = $1`, [id])).rowCount) throw new HttpError(404, "제안을 찾을 수 없어요.");
      return { ok: true };
    });
  });
}
