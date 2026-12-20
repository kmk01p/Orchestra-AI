"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useEffect, type ReactNode } from "react";
import { Icon } from "./Icon";

/** 페이지 이동. 체험판(브라우저 단독 데모)에서는 진짜 이동 대신 화면만 바꾼다. */
export function go(url: string) {
  const demo = (globalThis as { __orchGo?: (u: string) => void }).__orchGo;
  if (demo) demo(url); else location.href = url;
}
export const hasQuery = (k: string) => {
  const demo = (globalThis as { __orchQuery?: string }).__orchQuery;
  return new URLSearchParams(demo ?? location.search).has(k);
};

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ? tx(j.error) : tx("문제가 생겼어요. 다시 시도해 주세요."));
  return j as T;
}

export function Modal({ onClose, children, wide }: { onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export function Drawer({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <aside className={`drawer ${wide ? "wide" : ""}`} role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <div className="dhead"><h2 style={{ fontSize: 20 }}>{title}</h2><span className="spacer" /><button className="iconbtn" onClick={onClose} aria-label={tx("닫기")}><Icon name="close" /></button></div>
        <div className="dbody">{children}</div>
      </aside>
    </div>
  );
}

// 아주 작은 마크다운 보기 (제목, 목록, 표, 코드, 인용, 굵게). 모든 글자는 먼저 이스케이프해서 안전하게.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
export function mdToHtml(md: string) {
  const out: string[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("```")) {
      const buf: string[] = [];
      while (++i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i]);
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
    } else if (/^#{1,3} /.test(l)) {
      const n = l.match(/^#+/)![0].length;
      out.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`);
    } else if (l.startsWith("|")) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].startsWith("|"); i++) {
        if (!/^\|[\s:|-]+\|?$/.test(lines[i])) rows.push(lines[i].replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      }
      i--;
      out.push(`<table>${rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join("")}</tr>`).join("")}</table>`);
    } else if (/^\s*([-*]|\d+\.) /.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: string[] = [];
      for (; i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(/^\s*([-*]|\d+\.) /, ""))}</li>`);
      i--;
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (l.startsWith("> ")) {
      out.push(`<blockquote>${inline(l.slice(2))}</blockquote>`);
    } else if (l.trim()) {
      out.push(`<p>${inline(l)}</p>`);
    }
  }
  return out.join("");
}

export function Markdown({ text }: { text: string }) {
  return <div className="md" dangerouslySetInnerHTML={{ __html: mdToHtml(text) }} />;
}

export const TIER: Record<string, { short: string; long: string }> = trDeep({
  reasoning: { short: "깊이 생각", long: "깊이 생각하는 모델 (Opus) · 비쌈" },
  coding: { short: "빠른 손", long: "만들기에 강한 모델 (Sonnet) · 보통" },
  light: { short: "알뜰", long: "가볍고 저렴한 모델 (Haiku) · 저렴" },
});
