"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { api, Drawer, Markdown, Tip } from "../ui";
import { FolderForm, ProgramForm } from "./Plugins";

/**
 * 📚 LLM 위키: 팀이 읽고 쓰는 지식 창고. 자료를 넣으면 서로 이어진 글로 정리하고, 끝난 일도 글로 남긴다.
 * 내 컴퓨터의 폴더(마크다운)라서 LLM Wiki 앱이나 옵시디언으로도 열 수 있다.
 */
type Page = { path: string; title: string; kind: string };
type Ingest = { state: "running" | "done" | "failed"; left: number; done: number; error?: string };
type Wiki = { id: string; name: string; path: string; autosave: boolean; readonly: boolean; enabled: boolean; shaped: boolean; sources: number; fresh: number; pages: Page[]; ingest: Ingest | null; error: string | null };
type View = null | "add" | "new" | "folder" | "app";
const KIND: Record<string, string> = trDeep({ queries: "끝낸 일", sources: "자료 요약", entities: "사람·회사·제품", concepts: "개념과 방법", synthesis: "종합", comparisons: "비교", "": "그 밖의 글" });
const ORDER = ["queries", "sources", "concepts", "entities", "synthesis", "comparisons", ""];

export function WikiDrawer({ onClose, toast, onAddress }: { onClose: () => void; toast: (m: string) => void; onAddress: () => void }) {
  const [d, setD] = useState<{ local: boolean; wikis: Wiki[] } | null>(null), [view, setView] = useState<View>(null), [id, setId] = useState<string | null>(null);
  const load = useCallback(() => api<{ local: boolean; wikis: Wiki[] }>("/api/wiki").then(setD).catch(() => setD((x) => x ?? { local: false, wikis: [] })), []);
  const w = d?.wikis.find((x) => x.id === id) ?? d?.wikis[0], busy = w?.ingest?.state === "running";
  useEffect(() => { load(); const t = setInterval(load, busy ? 2000 : 8000); return () => clearInterval(t); }, [load, busy]);
  const done = (m: string) => { toast(m); setView(null); setId(null); load(); };
  const adding = view ?? (d && !w ? "add" : null);
  return (
    <Drawer wide title={tx("LLM 위키")} onClose={onClose} tip={tx("팀은 일하기 전에 위키에서 관련 글을 찾아 읽고, 끝난 일은 새 글로 남겨요. 쓸수록 팀이 아는 것이 쌓여요. 글은 내 컴퓨터의 마크다운 파일이라 LLM Wiki 앱이나 옵시디언으로도 열 수 있어요.")}>
      {!d ? <p className="muted">{tx("불러오는 중…")}</p> : adding ? (
        <div className="card stack">
          {(w || view) && <div className="row"><button className="iconbtn" aria-label={tx("뒤로")} onClick={() => setView(adding === "add" ? null : "add")}><Icon name="back" /></button>
            <b style={{ fontSize: 18 }}>{adding === "new" ? tx("새 위키 만들기") : adding === "folder" ? tx("있는 폴더 연결") : adding === "app" ? tx("LLM Wiki 앱과 연결") : tx("위키 더 연결하기")}</b></div>}
          {adding === "new" || adding === "folder" ? <FolderForm key={adding} fresh={adding === "new"} done={done} /> : adding === "app" ? <ProgramForm llmwiki done={done} /> : <Choose local={d.local} go={setView} onAddress={onAddress} />}
        </div>
      ) : w && <>
        {d.wikis.length > 1 && <div className="chips">{d.wikis.map((x) => <button key={x.id} className={`chip ${x.id === w.id ? "on" : ""}`} onClick={() => setId(x.id)}>{x.name}</button>)}</div>}
        <One key={w.id} w={w} reload={load} toast={toast} />
        {d.local && <button className="btn plain small" style={{ justifySelf: "start" }} onClick={() => setView("add")}><Icon name="plus" size={15} />{tx("위키 더 연결하기")}</button>}
      </>}
    </Drawer>
  );
}

function Choose({ local, go, onAddress }: { local: boolean; go: (v: View) => void; onAddress: () => void }) {
  const opt = (icon: string, t: string, s: string, f: () => void) => <button className="aiopt" onClick={f}><span className="mono"><Icon name={icon} size={18} /></span><span style={{ display: "grid", textAlign: "left" }}><b>{t}</b><small className="muted">{s}</small></span><Icon name="chevron" size={18} /></button>;
  return <>
    <p style={{ margin: 0 }}>{tx("AI가 읽고 쓰는 우리 팀만의 위키예요")}</p>
    {local ? <>
      {opt("plus", tx("새 위키 만들기"), tx("폴더, 차례, 기록, 쓰는 규칙까지 만들어 드려요"), () => go("new"))}
      {opt("book", tx("있는 폴더 연결"), tx("LLM Wiki 앱의 프로젝트 폴더나 옵시디언 폴더"), () => go("folder"))}
      {opt("code", tx("LLM Wiki 앱과 연결"), tx("앱의 똑똑한 찾기와 지식 그래프까지 팀이 함께 써요"), () => go("app"))}
    </> : opt("link", tx("위키의 MCP 주소로 연결"), tx("MCP 주소가 있는 위키"), onAddress)}
  </>;
}

function One({ w, reload, toast }: { w: Wiki; reload: () => unknown; toast: (m: string) => void }) {
  const [q, setQ] = useState(""), [hits, setHits] = useState<{ path: string; title: string }[] | null>(null), [page, setPage] = useState<{ path: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false), pick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setHits(null); return; }
    let on = true; const t = setTimeout(() => api<{ hits: { path: string; title: string }[] }>(`/api/wiki?id=${w.id}&q=${encodeURIComponent(q.trim())}`).then((r) => on && setHits(r.hits)).catch(() => on && setHits([])), 300);
    return () => { on = false; clearTimeout(t); };
  }, [q, w.id]);
  const act = async (fn: () => Promise<unknown>, m?: string) => { setBusy(true); try { await fn(); if (m) toast(m); } catch (e) { toast((e as Error).message); } finally { setBusy(false); reload(); } };
  const ingest = () => api("/api/wiki", "POST", { id: w.id, op: "ingest" });
  const open = (path: string) => api<{ path: string; text: string }>(`/api/wiki?id=${w.id}&path=${encodeURIComponent(path)}`).then(setPage).catch((e) => toast((e as Error).message));
  const add = (fs: FileList | null) => fs?.length && act(async () => {
    for (const f of [...fs]) {
      const r = await fetch(`/api/wiki?id=${w.id}&name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": f.type || "application/octet-stream" }, body: f });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? tx("파일을 올리지 못했어요."));
    }
    await ingest();
  }, tx("자료를 넣었어요. 팀이 읽고 정리할게요"));
  if (page) return (
    <article className="stack">
      <div className="row"><button className="btn ghost small" onClick={() => setPage(null)}><Icon name="back" size={15} />{tx("위키로")}</button><small className="muted plurl">{page.path}</small></div>
      <div className="card" onClick={(e) => { const a = (e.target as HTMLElement).closest("a"), h = a?.getAttribute("href"); if (h?.startsWith("#wiki=")) { e.preventDefault(); const n = decodeURIComponent(h.slice(6)).toLowerCase(), p = w.pages.find((x) => x.path.split("/").pop()!.replace(/\.[^.]+$/, "").toLowerCase() === n); if (p) open(p.path); else toast(tx("아직 없는 글이에요")); } }}><Markdown text={linked(page.text)} /></div>
    </article>
  );
  const run = w.ingest?.state === "running";
  return (
    <div className="stack">
      {w.error && <div className="notice" role="alert">{w.error}</div>}
      <div className="card wikihead">
        <span className="fic"><Icon name="book" size={20} /></span>
        <span style={{ display: "grid", minWidth: 0, flex: 1 }}><b style={{ fontSize: 17 }}>{w.name}</b><small className="muted plurl">{w.path}</small></span>
        <span className="pill">{tx("글 {0}개", [w.pages.length])}</span>{w.shaped && <span className="pill">{tx("원본 자료 {0}개", [w.sources])}</span>}
      </div>
      {w.shaped && !w.readonly && <div className="card stack">
        <div className="row"><b className="fl">{tx("자료 넣고 정리하기")}<Tip>{tx("PDF, 워드, 글 같은 자료를 넣으면 팀이 읽고 요약, 개념, 사람과 회사 글로 나눠 서로 연결해요. 원본은 raw/sources 폴더에 그대로 두고 고치지 않아요.")}</Tip></b><span className="spacer" />
          <input ref={pick} type="file" multiple hidden accept=".md,.markdown,.txt,.csv,.pdf,.docx,.xlsx,.pptx,.hwp,.hwpx,.html" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          <button className="btn yellow small" disabled={busy} onClick={() => pick.current?.click()}><Icon name="plus" size={15} />{tx("자료 넣기")}</button>
          {w.fresh > 0 && !run && <button className="btn ghost small" disabled={busy} onClick={() => act(ingest)}><Icon name="spark" size={15} />{tx("새 자료 {0}개 정리하기", [w.fresh])}</button>}</div>
        {run && <p className="row" style={{ margin: 0 }} role="status"><span className="spin" aria-hidden />{w.ingest!.left ? tx("정리하는 중이에요. {0}개 끝, {1}개 남음", [w.ingest!.done, w.ingest!.left]) : tx("정리하는 중이에요")}</p>}
        {w.ingest?.state === "failed" && <div className="notice">{tx("정리가 멈췄어요: {0}", [w.ingest.error ?? ""])}</div>}
      </div>}
      {!w.readonly && <label className="row" style={{ flexWrap: "nowrap" }}><input type="checkbox" checked={w.autosave} disabled={busy} onChange={(e) => { const on = e.target.checked; act(() => api(`/api/plugins/${w.id}`, "PATCH", { autosave: on }), on ? tx("이제 끝난 일을 위키에 남겨요") : tx("이제 부탁할 때만 저장해요")); }} /><span className="fl">{tx("끝난 일을 저절로 위키에 남기기")}<Tip>{tx("새 글만 만들고, 있던 글은 고치거나 지우지 않아요")}</Tip></span></label>}
      <label className="libsearch"><Icon name="search" size={17} /><input value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={tx("위키에서 찾기")} aria-label={tx("위키에서 찾기")} /></label>
      {hits ? (hits.length ? <List pages={hits.map((h) => ({ ...h, kind: "" }))} open={open} /> : <p className="muted">{tx("찾은 글이 없어요.")}</p>)
        : !w.pages.length ? <p className="muted">{tx("아직 글이 없어요. 자료를 넣거나 팀에게 일을 맡기면 쌓여요.")}</p>
        : ORDER.map((k) => { const ps = w.pages.filter((p) => (p.kind in KIND ? p.kind : "") === k); return !ps.length ? null : <section key={k} className="stack" style={{ gap: 6 }}><b>{KIND[k]} <small className="muted">{ps.length}</small></b><List pages={ps} open={open} /></section>; })}
    </div>
  );
}
function List({ pages, open }: { pages: Page[]; open: (p: string) => void }) {
  const [all, setAll] = useState(false);
  return <div className="wikilist">{pages.slice(0, all ? undefined : 8).map((p) => <button key={p.path} onClick={() => open(p.path)}><Icon name="file" size={16} /><span>{p.title}</span></button>)}
    {pages.length > 8 && !all && <button className="more" onClick={() => setAll(true)}>{tx("{0}개 더 보기", [pages.length - 8])}</button>}</div>;
}
/** 머리말(YAML)은 숨기고, [[글 이름]] 을 누를 수 있는 링크로 */
const linked = (t: string) => t.replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, "").replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, to: string, as?: string) => `[${as ?? to}](#wiki=${encodeURIComponent(to.trim().split("/").pop()!).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))})`);
