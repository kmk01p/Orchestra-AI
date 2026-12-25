import { requireUser } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { openProject } from "@/lib/projects";

// 이 프로젝트로 들어가기
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    if (!(await openProject(await requireUser(), (await params).id))) throw new HttpError(404, "프로젝트를 찾을 수 없어요.");
    return { ok: true };
  });
}
