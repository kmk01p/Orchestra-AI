"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useState, type ReactNode } from "react";
import { Tip } from "./Tip";
export { Tip } from "./Tip";
import { copyText } from "@/lib/copy";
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

export function Modal({ onClose, children, wide, cls = "" }: { onClose: () => void; children: ReactNode; wide?: boolean; cls?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className={`modal ${wide ? "wide" : ""} ${cls}`} role="dialog" aria-modal onClick={(e) => e.stopPropagation()}><CloseX onClose={onClose} />{children}</div>
    </div>
  );
}

/** 창 오른쪽 위의 X. 내용을 아래로 내려도 늘 보인다 */
export function CloseX({ onClose }: { onClose: () => void }) {
  return <button type="button" className="iconbtn mclose" onClick={onClose} aria-label={tx("닫기")} title={tx("닫기")}><Icon name="close" /></button>;
}

export function Drawer({ title, tip, onClose, children, wide }: { title: ReactNode; tip?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <aside className={`drawer ${wide ? "wide" : ""}`} role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
        <div className="dhead"><h2 style={{ fontSize: 20 }}>{title}</h2>{tip && <Tip>{tip}</Tip>}<span className="spacer" /><button className="iconbtn" onClick={onClose} aria-label={tx("닫기")}><Icon name="close" /></button></div>
        <div className="dbody">{children}</div>
      </aside>
    </div>
  );
}

// 아주 작은 마크다운 보기 (제목, 목록, 표, 코드, 인용, 굵게). 모든 글자는 먼저 이스케이프해서 안전하게.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\[([^\]]+)\]\((#wiki=[^)\s]+)\)/g, '<a href="$2">$1</a>'); // 위키 안의 글끼리만 링크로 만든다 (Wiki.tsx)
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
      for (; i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i]); i++) items.push(`<li>${inline(lines[i].replace(/^\s*([-*]|\d+\.) /, "").replace(/^\[ \] /, "☐ ").replace(/^\[x\] /i, "☑ "))}</li>`);
      i--;
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
    } else if (/^>( |$)/.test(l)) {
      const buf: string[] = [];
      for (; i < lines.length && /^>( |$)/.test(lines[i]); i++) buf.push(inline(lines[i].slice(2)));
      i--;
      out.push(`<blockquote>${buf.join("<br>")}</blockquote>`);
    } else if (/^-{3,}$/.test(l)) {
      out.push("<hr>");
    } else if (l.trim()) {
      out.push(`<p>${inline(l)}</p>`);
    }
  }
  return out.join("");
}

export function Markdown({ text }: { text: string }) {
  return <div className="md" dangerouslySetInnerHTML={{ __html: mdToHtml(text) }} />;
}

/** 복사 버튼: 됐으면 '복사됨', 브라우저가 막으면 직접 복사할 수 있는 창을 띄운다. md면 표·제목 모양도 함께 복사 */
export function CopyButton({ text, md, bare }: { text: string; md?: boolean; bare?: boolean }) {
  const [ok, setOk] = useState(false);
  const [manual, setManual] = useState(false);
  return (
    <>
      <button type="button" className={bare ? "copymini" : "btn ghost small"} aria-label={tx("복사")} title={tx("복사")} onClick={async () => {
        const html = md ? mdToHtml(text).replace(/<table>/g, '<table border="1" style="border-collapse:collapse">') : undefined;
        if (await copyText(text, html)) { setOk(true); setTimeout(() => setOk(false), 1500); } else setManual(true);
      }}><Icon name={ok ? "check" : "copy"} size={bare ? 14 : 15} />{bare ? null : ok ? tx("복사됨") : tx("복사")}</button>
      {manual && (
        <Modal onClose={() => setManual(false)}>
          <h2 style={{ margin: 0, fontSize: 20 }}>{tx("직접 복사해 주세요")}</h2>
          <p className="muted" style={{ margin: 0 }}>{tx("브라우저가 자동 복사를 막았어요. 아래 글이 모두 선택돼 있으니 Ctrl+C (맥은 ⌘C)를 눌러 주세요.")}</p>
          <textarea className="textarea" readOnly rows={10} value={text} ref={(el) => { el?.focus(); el?.select(); }} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn" onClick={() => setManual(false)}>{tx("닫기")}</button>
        </Modal>
      )}
    </>
  );
}
