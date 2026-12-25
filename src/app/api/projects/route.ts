import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/http";
import { createProject, listProjects } from "@/lib/projects";

// 내 프로젝트 목록 (최근에 쓴 순)
export async function GET() {
  return handle(async () => ({ projects: await listProjects(await requireUser()) }));
}

// 새 프로젝트 만들기 (이어서 팀 만들기 화면으로 간다)
export async function POST() {
  return handle(async () => ({ id: await createProject(await requireUser()) }));
}
