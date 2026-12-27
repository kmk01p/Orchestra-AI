"use client";
import { tx } from "@/lib/i18n";
import { LIB_LABEL, type LibItem, type LibKind } from "@/lib/library-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { Icon, type IconName } from "../Icon";
import { api } from "../ui";
import { DocViewer } from "./Drawers";
import { timeAgo } from "./types";

const ICON: Record<LibKind, IconName> = { doc: "book", table: "board", copy: "pencil", code: "code", meeting: "users" };
const KINDS: LibKind[] = ["doc", "table", "copy", "code", "meeting"];
const STATE = (s: string) => s === "done" ? { t: tx("완료"), c: "ok" } : s === "awaiting_approval" ? { t: tx("결재 대기"), c: "warn" } : s === "failed" ? { t: tx("멈춤"), c: "bad" } : { t: tx("작업 중"), c: "acc" };

/**
 * 결과물 보관함: 팀이 만든 것을 모두 한곳에. 일마다 가장 새 결과물 하나씩 보인다.
 * 종류로 거르고, 제목과 내용에서 찾고, 별표로 모아 두고, 한꺼번에 내려받는다.
 */
export function LibraryTab({ toast, onWiki }: { toast: (m: string) => void; onWiki: () => void }) {
  const [items, setItems] = useState<LibItem[] | null>(null);
  const [q, setQ] = useState(""), [kind, setKind] = useState<LibKind | "all" | "star">("all");
  const [by, setBy] = useState<"new" | "request">("new");
  const [doc, setDoc] = useState<string | null>(null), [zip, setZip] = useState("");
  const query = useRef("");
  const load = useRef(async () => {
    const asked = query.current;
    try { const r = await api<{ items: LibItem[] }>(`/api/library?q=${encodeURIComponent(asked)}`); if (asked === query.current) setItems(r.items); } catch { setItems((x) => x ?? []); }
  });
  useEffect(() => { const t = setTimeout(() => { query.current = q.trim(); load.current(); }, q ? 300 : 0); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const t = setInterval(() => load.current(), 5000); return () => clearInterval(t); }, []);
  const shown = useMemo(() => (items ?? []).filter((x) => kind === "all" || (kind === "star" ? x.starred : x.kind === kind)), [items, kind]);
  const groups = useMemo(() => {
    if (by === "new") return [{ id: "all", t: "", list: [...shown.filter((x) => x.starred), ...shown.filter((x) => !x.starred)] }];
    const m = new Map<string, LibItem[]>();
    for (const x of shown) m.set(x.group_id, [...(m.get(x.group_id) ?? []), x]);
    return [...m].map(([id, list]) => ({ id, t: list[0].request, list }));
  }, [shown, by]);
  const star = async (x: LibItem) => {
    setItems((l) => l?.map((y) => (y.id === x.id ? { ...y, starred: !x.starred } : y)) ?? null);
    try { await api(`/api/library/${x.task_id}`, "PATCH", { starred: !x.starred }); } catch (e) { toast((e as Error).message); load.current(); }
  };
  async function download() {
    setZip("0");
    try {
      const { zipDocs, saveFile } = await import("@/lib/export-doc");
      const docs: { title: string; content: string; dir: string; kind: string }[] = [];
      for (const [i, x] of shown.entries()) { setZip(`${i + 1}/${shown.length}`); docs.push({ title: x.title, kind: x.kind, dir: LIB_LABEL[x.kind], content: (await api<{ content: string }>(`/api/deliverables/${x.id}`)).content }); }
      await saveFile(`${tx("결과물 모음")}.zip`, await zipDocs(docs));
    } catch (e) { toast((e as Error).message || tx("파일을 만들지 못했어요. 잠시 뒤 다시 해 보세요.")); }
    setZip("");
  }
  const count = (k: LibKind | "star") => (items ?? []).filter((x) => (k === "star" ? x.starred : x.kind === k)).length;
  return (
    <div className="worktab libtab">
      <div className="whead">
        <h1>{tx("결과물")}</h1><span className="spacer" />
        <button className="btn ghost small" onClick={onWiki}><Icon name="book" size={15} />{tx("LLM 위키")}</button>
        <button className="btn ghost small" disabled={!!zip || !shown.length} onClick={download}>{zip ? <span className="spin" aria-hidden /> : <Icon name="download" size={15} />}{zip ? tx("모으는 중 {0}", [zip]) : tx("{0}개 한꺼번에 받기", [shown.length])}</button>
      </div>
      <div className="libbar">
        <label className="libsearch"><Icon name="search" size={17} /><input value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={tx("제목, 내용, 팀원 이름으로 찾기")} aria-label={tx("결과물 찾기")} /></label>
        <div className="seg"><button className={by === "new" ? "on" : ""} onClick={() => setBy("new")}>{tx("최신순")}</button><button className={by === "request" ? "on" : ""} onClick={() => setBy("request")}>{tx("부탁별")}</button></div>
      </div>
      <div className="chips libkinds">
        <button className={`chip ${kind === "all" ? "on" : ""}`} onClick={() => setKind("all")}>{tx("전체")} <small>{items?.length ?? 0}</small></button>
        {KINDS.map((k) => <button key={k} className={`chip ${kind === k ? "on" : ""}`} disabled={!count(k) && kind !== k} onClick={() => setKind(k)}><Icon name={ICON[k]} size={15} />{LIB_LABEL[k]} <small>{count(k)}</small></button>)}
        <button className={`chip ${kind === "star" ? "on" : ""}`} disabled={!count("star") && kind !== "star"} onClick={() => setKind("star")}><Icon name="star" size={15} />{tx("별표")} <small>{count("star")}</small></button>
      </div>
      {items === null ? <p className="muted">{tx("불러오는 중…")}</p>
        : !shown.length ? <div className="card muted libempty"><Icon name="box" size={26} />{q ? tx("찾는 결과물이 없어요. 다른 말로 찾아보세요.") : tx("아직 결과물이 없어요. 팀장에게 일을 맡기면 보고서, 표, 글, 코드가 여기에 차곡차곡 모여요.")}</div>
        : groups.map((g) => (
          <section key={g.id} className="libgroup">
            {g.t && <h3>{g.t} <span className="muted">{g.list.length}</span></h3>}
            <div className="libgrid">
              {g.list.map((x) => { const s = STATE(x.status); return (
                <article key={x.id} className="libcard">
                  <button className="libopen" onClick={() => setDoc(x.id)}>
                    <span className="libtop"><span className={`fic k-${x.kind}`}><Icon name={ICON[x.kind]} size={18} /></span><small>{LIB_LABEL[x.kind]}{x.version > 1 ? ` · v${x.version}` : ""}</small></span>
                    <b>{x.title}</b><span className="libsnip">{x.snippet}</span>
                  </button>
                  <footer><span className="libface"><Avatar n={x.avatar} /></span><small className="muted">{x.owner} · {timeAgo(x.created_at)}</small><span className="spacer" />
                    {x.status !== "done" && <span className={`pill tiny ${s.c}`}>{s.t}</span>}
                    <button className={`iconbtn star ${x.starred ? "on" : ""}`} aria-pressed={x.starred} aria-label={x.starred ? tx("별표 빼기") : tx("별표 달기")} onClick={() => star(x)}><Icon name="star" size={17} /></button></footer>
                </article>); })}
            </div>
          </section>
        ))}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}
