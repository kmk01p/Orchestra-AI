import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { getLead } from "@/lib/engine/office";
import { enqueue } from "@/lib/engine/queue";
import { listSuggestions, readGuide, roadmap, startStep } from "@/lib/guide";
import { body, handle, HttpError } from "@/lib/http";

/** 지금 할 일을 찾아보거나 점검하는 중인지 */
const PENDING = `SELECT 1 FROM jobs WHERE tenant_id = current_tenant_id() AND type IN ('guide.plan', 'guide.check', 'guide.week') AND status IN ('queued','running') LIMIT 1`;

// 로드맵 한 벌: 단계와 지금 위치, 할 일 순서, 빠지기 쉬운 것, 목표 숫자, 이 분야에서 알아 둘 것
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => {
      // 켜 두고 쓰는 동안에도 '최근에 쓴 프로젝트'로 남게 한다 (안 쓰는 프로젝트는 팀장이 스스로 점검하지 않는다)
      await db.query(`UPDATE tenants SET last_opened_at = now() WHERE last_opened_at < now() - interval '1 hour'`);
      const g = await readGuide(db);
      return { ...(await roadmap(db)), know: g?.know ?? [], sources: g?.sources ?? [], auto: g?.auto !== false, pending: !!(await db.query(PENDING)).rowCount };
    });
  });
}

const Body = z.object({ check: z.boolean().optional(), week: z.boolean().optional(), auto: z.boolean().optional(), start: z.array(z.uuid()).min(1).max(5).optional() });
// 새로 제안받기 · 지금 점검받기(check) · 이번 주 할 일 받기(week) · 여러 일을 한꺼번에 맡기기(start) · 스스로 점검하기 켜고 끄기(auto)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant(), b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => {
      if (b.auto !== undefined) await db.query(`UPDATE tenants SET guide = guide || jsonb_build_object('auto', $1::boolean) WHERE guide IS NOT NULL`, [b.auto]);
      else if (b.start) {
        await db.query(`SELECT id FROM suggestions WHERE id = ANY($1) FOR UPDATE`, [b.start]); // 두 번 눌러도 한 번만
        const list = (await listSuggestions(db)).filter((x) => b.start!.includes(x.id) && x.state === "open"), lead = await getLead(db);
        if (!lead) throw new HttpError(404, "팀장이 없어요.");
        if (!list.length) throw new HttpError(409, "이미 하고 있는 일이에요.");
        for (const x of list) await startStep(db, s.tenantId, lead.id, x);
        return { ok: true, started: list.length };
      } else if (!(await db.query(PENDING)).rowCount) await enqueue(db, s.tenantId, b.week ? "guide.week" : b.check ? "guide.check" : "guide.plan", b.check || b.week ? {} : { refresh: true }, 0);
      return { ok: true };
    });
  });
}
