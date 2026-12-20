import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { hrReport } from "@/lib/engine/hr";
import { handle } from "@/lib/http";

// 인사팀 보고서: 오늘 AI 사용량, 한도, 누가 얼마나 썼는지, 출퇴근 상태
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, (db) => hrReport(db));
  });
}
