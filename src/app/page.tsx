import { Landing } from "@/components/landing/Landing";
import { Projects } from "@/components/projects/Projects";
import { getSession } from "@/lib/auth";
import { isLocal } from "@/lib/mode";

export const dynamic = "force-dynamic";
// 설치형: 바로 내 프로젝트 목록 / 공개 서버: 로그인했으면 목록, 아니면 소개 화면
export default async function Page() {
  return isLocal() || (await getSession()) ? <Projects /> : <Landing />;
}
