import { requireUser } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { resetProject } from "@/lib/projects";

// 새로 시작: 대화·작업·결과물·반복 업무·일정·기억을 비운다. 팀과 파일, 연결한 AI는 그대로
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    if (!(await resetProject(await requireUser(), (await params).id))) throw new HttpError(404, "프로젝트를 찾을 수 없어요.");
    return { ok: true };
  });
}
