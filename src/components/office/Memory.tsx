"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { api, Drawer } from "../ui";
import { timeAgo } from "./types";

type Kind = "preference" | "fact" | "decision" | "result" | "note";
type Mem = { id: number; content: string; kind: Kind; source: "user" | "lead" | "system"; pinned: boolean; uses?: number; created_at: string; score?: number };
type List = { mode: "list" | "vector" | "text"; vector: boolean; embedded: number; total: number; memories: Mem[] };
const KIND: Record<Kind, string> = trDeep({ preference: "선호", fact: "사실", decision: "결정", result: "한 일", note: "메모" });
const SOURCE: Record<Mem["source"], string> = trDeep({ user: "대표", lead: "팀장", system: "자동" });

/** 회사 기억: 팀장·팀원이 일할 때 참고하는 공통 기억. 보고, 찾고, 더하고, 고정하고, 지운다. */
export function MemoryDrawer({ onClose, toast }: { onClose: () => void; toast: (m: string) => void }) {
  const [d, setD] = useState<List | null>(null);
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>("preference");
  const [busy, setBusy] = useState(false);
  const load = (query = q) => api<List>(`/api/memory${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`).then(setD).catch((e) => toast(e.message));
  useEffect(() => { load(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 2) return;
    setBusy(true);
    try { await api("/api/memory", "POST", { content: text.trim(), kind }); setText(""); toast(tx("기억했어요. 다음 일부터 참고해요.")); await load(); }
    catch (x) { toast((x as Error).message); } finally { setBusy(false); }
  }
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); toast(msg); await load(); } catch (x) { toast((x as Error).message); } };

  return (
    <Drawer title={tx("팀의 기억")} onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>{tx("팀장과 팀원이 일할 때 여기서")}{" "}<b>{tx("관련 있는 것만")}</b>{" "}{tx("골라 읽어요. 팀장에게 “기억해 줘: …”라고 말해도 저장돼요. 끝난 일과 결재 결정은 자동으로 쌓여요.")}</p>
      <form className="card stack" onSubmit={add}>
        <div className="chips">{(["preference", "fact", "decision", "note"] as Kind[]).map((k) =>
          <button type="button" key={k} className={`chip small ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{KIND[k]}</button>)}</div>
        <textarea className="input" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={kind === "preference" ? tx("예: 홍보 글은 반말 말고 존댓말로 써 주세요") : kind === "fact" ? tx("예: 우리 고객은 20~30대 직장인이에요") : tx("예: 다음 달부터 가격을 9,900원으로 정했어요")} />
        <button className="btn" disabled={busy || text.trim().length < 2}><Icon name="plus" size={16} />{tx("기억하기")}</button>
      </form>
      <form className="row" onSubmit={(e) => { e.preventDefault(); load(); }} style={{ flexWrap: "nowrap" }}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("기억 찾기 (예: 말투, 가격)")} style={{ flex: 1 }} />
        <button className="btn ghost">{tx("찾기")}</button>
        {q && <button type="button" className="btn plain" onClick={() => { setQ(""); load(""); }}>{tx("전체")}</button>}
      </form>
      {d && (
        <small className="muted">
          {tx("{0}개 · {1}{2}", [d.total, d.vector ? (d.embedded ? tx("의미 검색 켜짐 ({0}개 준비)", [d.embedded]) : tx("의미 검색 준비됨 · 제미나이를 연결하면 켜져요")) : tx("글자 검색"), d.mode !== "list" && ` · ${d.mode === "vector" ? tx("의미가 가까운 순") : tx("글자가 겹치는 순")}`])}
        </small>
      )}
      <div className="stack">
        {d?.memories.length === 0 && <div className="card muted">{q ? tx("찾는 기억이 없어요.") : tx("아직 기억이 없어요. 위에서 첫 기억을 더해 보세요.")}</div>}
        {d?.memories.map((m) => (
          <div key={m.id} className={`memrow ${m.pinned ? "pinned" : ""}`}>
            <div className="memtext">
              <span>{m.content}</span>
              <small className="muted"><span className="pill tiny">{KIND[m.kind]}</span> {SOURCE[m.source]} · {timeAgo(m.created_at)}{m.uses ? tx(" · {0}번 참고", [m.uses]) : ""}</small>
            </div>
            <button className={`iconbtn ${m.pinned ? "acc" : ""}`} aria-label={m.pinned ? tx("고정 풀기") : tx("항상 참고하도록 고정")} title={m.pinned ? tx("고정 풀기") : tx("모든 일에 항상 참고 (최대 20개)")}
              onClick={() => act(() => api(`/api/memory/${m.id}`, "PATCH", { pinned: !m.pinned }), m.pinned ? tx("고정을 풀었어요") : tx("모든 일에 항상 참고해요"))}><Icon name="pin" size={17} /></button>
            <button className="iconbtn" aria-label={tx("잊기")} onClick={() => act(() => api(`/api/memory/${m.id}`, "DELETE"), tx("잊었어요"))}><Icon name="trash" size={17} /></button>
          </div>
        ))}
      </div>
    </Drawer>
  );
}
