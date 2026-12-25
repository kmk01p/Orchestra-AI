import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { firstWorkspace } from "@/lib/projects";

// 처음 시작할 때: 빈 프로젝트를 먼저 만든다 (AI 연결을 팀 만들기보다 먼저 하기 위해). 이미 있으면 그대로.
export async function POST() {
  return handle(async () => {
    const s = await requireUser();
    if (s.tenantId) return { ok: true, created: false };
    await firstWorkspace(s);
    return { ok: true, created: true };
  });
}
