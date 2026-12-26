import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { pool, withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { answer, getConsent, nextQuestion, setConsent, usageOn } from "@/lib/usage";

// 익명 사용 통계: 지금 물어볼 것이 있는지
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    if (!usageOn()) return { on: false, consent: null, ask: false, question: null };
    const consent = await getConsent();
    const ask = consent === null && (await pool.query<{ y: boolean }>("SELECT usage_any() AS y")).rows[0].y;
    return { on: true, consent, ask, question: ask ? null : await withTenant(s.tenantId, nextQuestion) };
  });
}

const Body = z.union([
  z.object({ consent: z.boolean() }),
  z.object({ taskId: z.string().uuid(), manual: z.number().int().min(1).max(10000).nullable() }),
]);
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    if (!usageOn()) throw new HttpError(404, "찾을 수 없어요.");
    if ("consent" in b) await setConsent(b.consent);
    else await withTenant(s.tenantId, (db) => answer(db, b.taskId, b.manual));
    return { ok: true };
  });
}
