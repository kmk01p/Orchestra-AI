import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LangRoot } from "@/components/Lang";
import { txIn } from "@/lib/i18n";
import { metaLang } from "@/lib/meta";

export async function generateMetadata(): Promise<Metadata> {
  const l = await metaLang();
  const t = (ko: string) => txIn(l, null, ko);
  return {
    title: t("오케스트라 — 팀장에게 말하면 AI 팀이 일해요"),
    description: t("팀장 한 명에게 말하면 개발·마케팅·디자인 AI 팀원이 나눠서 일해요. 오픈소스 · 비영리 · 무료."),
    applicationName: t("오케스트라"),
    appleWebApp: { capable: true, title: t("오케스트라"), statusBarStyle: "default" },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* 고른 언어가 한국어가 아니면, 번역이 끝날 때까지 잠깐 화면을 가린다 (최대 1.5초) */}
        <script dangerouslySetInnerHTML={{ __html: "try{var l=localStorage.getItem('orchestra.lang');if(l&&l!=='ko'){var d=document.documentElement;d.setAttribute('data-lang-pending','');d.lang=l;setTimeout(function(){d.removeAttribute('data-lang-pending')},1500)}}catch(e){}" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body><LangRoot>{children}</LangRoot></body>
    </html>
  );
}
