import { TopNav } from "@/components/TopNav";
import { AuthForm } from "@/components/auth/AuthForm";
import { pageMeta } from "@/lib/meta";
export const generateMetadata = () => pageMeta("가입 — 오케스트라");
export default function Page() { return (<><TopNav /><main className="wrap"><AuthForm mode="signup" /></main></>); }
