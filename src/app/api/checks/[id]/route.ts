import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { getLead } from "@/lib/engine/office";
import { addStep, listChecks, roadmap, startStep } from "@/lib/guide";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { checkAsk } from "@/lib/road";

type P = { params: Promise<{ id: string }> };
const good = (id: string) => { if (!z.uuid().safeParse(id).success) throw new HttpError(404, "점검 항목을 찾을 수 없어요."); };

// 챙겼는지 표시하기 (na: 우리에게 해당 없음)
export async function PATCH(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params, b = await body(req, z.object({ state: z.enum(["open", "done", "na"]) }));
    good(id);
    return withTenant(s.tenantId, async (db) => {
      if (!(await db.query(`UPDATE checks SET state = $2 WHERE id = $1`, [id, b.state])).rowCount) throw new HttpError(404, "점검 항목을 찾을 수 없어요.");
      return { ok: true };
    });
  });
}
// 팀에게 준비를 맡기기: 할 일로 넣고 바로 시작한다
export async function POST(_req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params;
    good(id);
    return withTenant(s.tenantId, async (db) => {
      const c = (await listChecks(db)).find((x) => x.id === id), lead = await getLead(db);
      if (!c) throw new HttpError(404, "점검 항목을 찾을 수 없어요.");
      if (!lead) throw new HttpError(404, "팀장이 없어요.");
      const r = await roadmap(db), title = tx("{0} 준비", [c.title]), old = r.items.find((x) => x.title === title && x.state !== "done");
      if (old?.state === "doing") throw new HttpError(409, "이미 하고 있는 일이에요.");
      const step = { title, why: c.why, request: checkAsk(c), phase: r.stages.find((x) => x.now)?.name ?? c.stage };
      await startStep(db, s.tenantId, lead.id, { id: old?.id ?? (await addStep(db, s.tenantId, step)), request: step.request });
      return { ok: true };
    });
  });
}
