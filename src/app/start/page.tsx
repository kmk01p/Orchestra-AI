import { Wizard } from "@/components/wizard/Wizard";
import { pageMeta } from "@/lib/meta";
export const generateMetadata = () => pageMeta("내 조직 만들기 — 오케스트라");
export default function Page() { return <Wizard />; }
