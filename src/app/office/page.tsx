import { OfficeApp } from "@/components/office/OfficeApp";
import { pageMeta } from "@/lib/meta";
export const generateMetadata = () => pageMeta("내 오피스 — 오케스트라");
export default function Page() { return <OfficeApp />; }
