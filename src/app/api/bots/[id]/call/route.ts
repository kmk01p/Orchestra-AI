import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenantSteps } from "@/lib/db";
import { memberCall } from "@/lib/engine/call";
import { body, handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const Line = z.object({ who: z.enum(["me", "bot"]), text: z.string().max(2000) });
const Body = z.object({ text: z.string().trim().min(1).max(4000), said: z.array(Line).max(30).default([]) });

// 🎥 팀원과 통화: 하는 일을 묻고 답을 듣는다. 새로 부탁한 일은 팀장에게 전한다 (일은 늘 팀장이 나눈다)
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant(), { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "팀원을 찾을 수 없어요.");
    const b = await body(req, Body);
    return withTenantSteps(s.tenantId, (db) => memberCall(db, s.tenantId, id, b.text, b.said.slice(-10)));
  });
}
