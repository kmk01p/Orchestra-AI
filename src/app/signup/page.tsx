import { redirect } from "next/navigation";
import { isLocal } from "@/lib/mode";
import { TopNav } from "@/components/TopNav";
import { AuthForm } from "@/components/auth/AuthForm";
import { pageMeta } from "@/lib/meta";
export const generateMetadata = () => pageMeta("가입 — 오케스트라");
export default function Page() {
  if (isLocal()) redirect("/"); // 설치형은 로그인이 없다
  return (<><TopNav /><main className="wrap"><AuthForm mode="signup" /></main></>);
}
