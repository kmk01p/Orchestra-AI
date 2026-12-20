"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { go } from "./ui";
import { LangButton } from "./Lang";

export function Logo() {
  return <a href="/" className="logo" aria-label={tx("오케스트라 홈")}><i /><span>{tx("오케스트라")}</span></a>;
}

// 랜딩·로그인·온보딩 공통 상단 바. 로그인 상태에 따라 버튼이 바뀐다.
export function TopNav() {
  const [me, setMe] = useState<{ user: unknown; workspace: { ready: boolean } | null } | null>(null);
  useEffect(() => { fetch("/api/me").then((r) => r.json()).then(setMe).catch(() => setMe({ user: null, workspace: null })); }, []);
  return (
    <header className="topnav">
      <Logo />
      <span className="spacer" />
      <LangButton />
      {me?.user ? (
        <>
          <a className="btn plain" href="#" onClick={async (e) => { e.preventDefault(); await fetch("/api/auth/logout", { method: "POST" }); go("/"); }}>{tx("로그아웃")}</a>
          <a className="btn yellow" href={me.workspace?.ready ? "/office" : "/start"}>{me.workspace?.ready ? tx("내 오피스로") : tx("이어서 만들기")}</a>
        </>
      ) : (
        <>
          <a className="btn plain" href="/login">{tx("로그인")}</a>
          <a className="btn yellow" href="/signup">{tx("무료로 시작")}</a>
        </>
      )}
    </header>
  );
}
