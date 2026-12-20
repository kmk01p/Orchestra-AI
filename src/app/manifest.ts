import type { MetadataRoute } from "next";
import { txIn } from "@/lib/i18n";
import { metaLang } from "@/lib/meta";

// 휴대폰 홈 화면에 앱처럼 추가할 수 있게 (PWA)
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const l = await metaLang();
  const t = (ko: string) => txIn(l, null, ko);
  return {
    name: t("오케스트라 — 팀장에게 말하면 AI 팀이 일해요"),
    short_name: t("오케스트라"),
    description: t("팀장 한 명에게 말하면 분야별 AI 팀원이 일하는 오픈소스 비영리 서비스"),
    start_url: "/office",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1240e0",
    lang: l,
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
