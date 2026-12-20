import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { shift } from "@/lib/engine/hr";
import { body, handle } from "@/lib/http";

const Body = z.object({ action: z.enum(["start", "end"]) });

// 출근 / 퇴근 — 일하고 있는 봇은 그대로 두고, 쉬는 봇만 들어오거나 나간다
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    return withTenant(s.tenantId, async (db) => ({ moved: await shift(db, s.tenantId, b.action) }));
  });
}
