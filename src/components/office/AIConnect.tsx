"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { api, Drawer } from "../ui";
import { Icon } from "../Icon";
import { LocalAI } from "../LocalAI";

/**
 * 🤖 AI 연결 — 돈 안 드는 '무료 API 키'로 내 팀을 진짜 AI로 일하게 하기
 * 초등학생도 따라 할 수 있게: 회사 하나 고르기 → [키 받으러 가기] → 복사 → 붙여 넣기 → [연결하기]
 */
type Conn = { id: string; provider: string; name: string; key_hint: string; models: Record<string, string[]>; enabled: boolean; free: boolean;
  paid: boolean; last_error: string | null; last_ok_at: string | null; base_url: string | null };
type Pv = "gemini" | "groq" | "openrouter" | "anthropic";
type Item = { id: string; name: string; base: string; doc: string; models: string[]; free: string[] };

const GUIDE: { id: Pv; emoji: string; name: string; tag: string; url: string; steps: string[]; ph: string }[] = trDeep([
  { id: "gemini", emoji: "G", name: "Gemini", tag: "추천 · 구글 계정만 있으면 1분, 무료", url: "https://aistudio.google.com/apikey",
    steps: ["[키 받으러 가기]를 눌러 구글 계정으로 로그인해요", "‘Create API key(API 키 만들기)’ 버튼을 눌러요", "만들어진 키 옆의 복사 버튼을 누르고, 여기로 돌아와 붙여 넣어요"], ph: "AQ. 또는 AIza로 시작하는 키" },
  { id: "groq", emoji: "Gq", name: "Groq", tag: "아주 빠른 응답 · 무료", url: "https://console.groq.com/keys",
    steps: ["[키 받으러 가기]를 눌러 구글이나 이메일로 가입해요", "‘Create API Key’를 누르고 이름은 아무거나 (예: orchestra)", "나온 키를 바로 복사해요 (한 번만 보여 줘요!)"], ph: "gsk_로 시작하는 키" },
  { id: "openrouter", emoji: "OR", name: "OpenRouter", tag: "여러 무료 모델을 한 키로", url: "https://openrouter.ai/keys",
    steps: ["[키 받으러 가기]를 눌러 가입해요", "‘Create Key’를 누르고 이름은 아무거나", "키를 복사해 붙여 넣어요. 결제 없이도 이름 끝이 :free 인 모델은 무료예요"], ph: "sk-or-로 시작하는 키" },
  { id: "anthropic", emoji: "C", name: "Claude", tag: "유료 · 내 Anthropic 키가 있다면", url: "https://console.anthropic.com/settings/keys",
    steps: ["[키 받으러 가기]에서 키를 만들어요 (요금은 내 계정에 청구돼요)", "키를 복사해 붙여 넣어요"], ph: "sk-ant-로 시작하는 키" },
]);

export function AIConnect({ onClose, toast, onChanged }: { onClose: () => void; toast: (m: string) => void; onChanged: () => void }) {
  return <Drawer title={tx("AI 연결")} onClose={onClose}><AIConnectPanel toast={toast} onChanged={onChanged} /></Drawer>;
}

/** 오피스 서랍과 처음 시작 화면(가입 직후)에서 같이 쓰는 본문 */
export function AIConnectPanel({ toast, onChanged, compact }: { toast: (m: string) => void; onChanged: (n: number) => void; compact?: boolean }) {
  const [list, setList] = useState<Conn[] | null>(null);
  const [serverKey, setServerKey] = useState(false), [local, setLocal] = useState(false);
  const [pick, setPick] = useState<Pv | null>(null);
  const [key, setKey] = useState("");
  const [any, setAny] = useState<Item | "address" | null>(null);
  const [tune, setTune] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => api<{ connections: Conn[]; server_key: boolean; local: boolean }>("/api/ai").then((r) => { setList(r.connections); setServerKey(r.server_key); setLocal(r.local); onChanged(r.connections.filter((c) => c.enabled).length + (r.local ? 1 : 0)); }).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const g = GUIDE.find((x) => x.id === pick);
  const [testing, setTesting] = useState<string | null>(null);
  async function test(c: Conn) {
    setTesting(c.id);
    try { const r = await api<{ model: string }>(`/api/ai/${c.id}`, "POST"); toast(tx("{0} 잘 돼요. ({1})", [c.name, r.model])); }
    catch (e) { toast((e as Error).message); }
    finally { setTesting(null); load(); }
  }

  async function connect() {
    if (!g) return;
    setBusy(true); setErr("");
    try {
      const r = await api<{ note?: string }>("/api/ai", "POST", { provider: g.id, key: key.trim() });
      toast(r.note ?? tx("{0} 연결 완료! 이제 팀장들이 진짜 AI로 일해요.", [g.name]));
      setPick(null); setKey("");
      load();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  const act = async (fn: () => Promise<unknown>, m: string) => { try { await fn(); toast(m); load(); } catch (e) { toast((e as Error).message); } };
  const connected = (id: string) => list?.find((c) => c.provider === id);

  return (
    <div className="aipanel">
      <LocalAI toast={toast} onChanged={load} />

      {!compact && <div className="aiwhy">
        <p><Icon name="spark" size={18} /><span><b>{tx("무료로 쓰는 AI.")}</b>{" "}{tx("AI 회사들이 개발자에게 무료로 주는 API 키를 붙여 넣으면 팀이 그 AI로 일해요. 오케스트라도, 여러분도 돈을 내지 않아요.")}</span></p>
        <ul>
          <li><Icon name="layers" size={16} />{tx("두 곳 이상 연결하면 한 곳이 무료 한도에 걸려도 다른 곳이 이어서 일해요.")}</li>
          <li><Icon name="bolt" size={16} />{tx("일이 너무 크면 작은 조각으로 나눠, 무료 AI들이 번갈아 이어서 해요. 그래서 계속 0원이에요.")}</li>
          <li><Icon name="key" size={16} />{tx("키는 암호화해서 보관하고, 끝 4자리만 보여요.")}</li>
        </ul>
      </div>}

      {list && list.length > 0 && (
        <div className="grid" style={{ gap: 8 }}>
          <b>{tx("연결된 AI (위에서부터 먼저 써요)")}</b>
          {list.map((c, i) => (
            <div key={c.id} className={`aiconn ${c.enabled ? "" : "off"}`}>
              <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
                <b className="row" style={{ gap: 8 }}><span className={`stat ${c.last_error ? "bad" : c.enabled ? "ok" : ""}`} />{i + 1}. {c.name} <small className="muted">{tx(c.key_hint)}</small>{c.paid && <span className="pill">{tx("유료 · 무료 AI가 모자랄 때만")}</span>}</b>
                <small className="muted">{tx("어려운 일: {0} · 보통: {1} · 쉬운 일: {2}", [c.models.reasoning?.[0] ?? "-", c.models.coding?.[0] ?? "-", c.models.light?.[0] ?? "-"])}</small>
                {c.last_error && <small className="warn-t">{tx("최근 문제: {0}", [c.last_error.slice(0, 120)])}</small>}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn small ghost" disabled={!!testing} onClick={() => test(c)}>{testing === c.id ? tx("확인하는 중…") : tx("되는지 확인")}</button>
                {i > 0 && <button className="btn ghost small" onClick={() => act(() => api(`/api/ai/${c.id}`, "PATCH", { first: true }), tx("맨 먼저 쓰도록 바꿨어요"))}>{tx("먼저 쓰기")}</button>}
                {c.provider !== "anthropic" && <button className="btn ghost small" onClick={() => setTune(tune === c.id ? null : c.id)}>{tx("모델 고르기")}</button>}
                <button className="btn ghost small" onClick={() => act(() => api(`/api/ai/${c.id}`, "PATCH", { enabled: !c.enabled }), c.enabled ? tx("잠시 껐어요") : tx("다시 켰어요"))}>{c.enabled ? tx("끄기") : tx("켜기")}</button>
                <button className="btn plain small" onClick={() => act(() => api(`/api/ai/${c.id}`, "DELETE"), tx("연결을 끊고 키를 지웠어요"))}>{tx("끊기")}</button>
              </div>
              {tune === c.id && <Models c={c} onDone={(m) => { setTune(null); toast(m); load(); }} />}
            </div>
          ))}
        </div>
      )}
      {list && list.length === 0 && !local && serverKey && <p className="muted" style={{ margin: 0 }}>{tx("지금은 서버에 넣어 둔 클로드 키로 일하고 있어요(코인 차감). 무료 AI를 연결하면 코인 없이 일해요.")}</p>}
      {list && list.length === 0 && !local && !serverKey && <div className="notice">{tx("지금은")}{" "}<b>{tx("체험 모드")}</b>{tx("예요. 미리 준비된 답으로 움직여요. 아래에서 하나만 연결해도 진짜 AI가 일해요.")}</div>}

      {any ? <AnyAI item={any === "address" ? null : any} onBack={() => setAny(null)} onDone={(m) => { setAny(null); toast(m); load(); }} /> : !g ? (
        <div className="aipick">
          <b>{tx("어디 AI를 연결할까요?")}</b>
          {GUIDE.map((x) => (
            <button key={x.id} className="aiopt" onClick={() => { setPick(x.id); setErr(""); }}>
              <span className="mono">{x.emoji}</span>
              <span style={{ display: "grid", textAlign: "left" }}><b>{x.name} {connected(x.id) && <span className="pill ok">{tx("연결됨")}</span>}</b><small className="muted">{x.tag}</small></span>
              <Icon name="chevron" size={18} />
            </button>
          ))}
          <Catalog list={list ?? []} onPick={setAny} toast={toast} reload={load} />
          <small className="muted">{tx("챗GPT나 그록 앱의 무료 계정·구독은 프로그램 연결을 허락하지 않아요. 같은 회사라도 ‘API 키’를 따로 받아야 여기서 쓸 수 있고, 보통 쓴 만큼 요금이 나와요.")}</small>
        </div>
      ) : (
        <div className="card aiguide">
          <div className="row"><button className="iconbtn" aria-label={tx("뒤로")} onClick={() => setPick(null)}><Icon name="back" /></button><span className="mono">{g.emoji}</span><b style={{ fontSize: 18 }}>{g.name}</b></div>
          <ol>{g.steps.map((t) => <li key={t}>{t}</li>)}</ol>
          {g.url && <a className="btn ghost" href={g.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={18} />{tx("키 받으러 가기")}</a>}
          <form className="grid" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); connect(); }}>
            <label className="field">{tx("키 붙여 넣기")}
              <input className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={g.ph} />
            </label>
            {err && <div className="notice">{err}</div>}
            <button className="btn yellow big" disabled={busy || key.trim().length < 10}>{busy ? tx("확인하는 중…") : tx("연결하기")}</button>
          </form>
        </div>
      )}
    </div>
  );
}

/** 원하는 AI 찾기: 이름으로 찾거나, 키만 붙여 넣어 알아보거나, 주소를 적는다. 앱에 없던 AI도 바로 붙는다 */
function Catalog({ list, onPick, toast, reload }: { list: Conn[]; onPick: (i: Item | "address") => void; toast: (m: string) => void; reload: () => void }) {
  const [q, setQ] = useState(""), [r, setR] = useState<{ items: Item[]; total: number } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  // 키를 붙여 넣은 것 같으면 찾기에 보내지 않는다 (주소창 기록에 남지 않게)
  const isKey = /^\S{20,}$/.test(q.trim()) && !/^https?:/i.test(q.trim());
  useEffect(() => { if (isKey) return; let on = true; const t = setTimeout(() => api<{ items: Item[]; total: number }>(`/api/ai/catalog?q=${encodeURIComponent(q.trim())}`).then((x) => on && setR(x)).catch(() => {}), q ? 300 : 0); return () => { on = false; clearTimeout(t); }; }, [q, isKey]);
  return (
    <div className="aipick">
      <b>{tx("다른 AI 찾기")}</b>
      <input className="input" type={isKey ? "password" : "text"} value={q} onChange={(e) => { setQ(e.target.value); setErr(""); }} placeholder={tx("AI 이름이나 모델 이름, 또는 가진 키를 붙여 넣기")} aria-label={tx("다른 AI 찾기")} autoComplete="off" spellCheck={false} />
      {isKey ? <>
        <button className="btn yellow" disabled={busy} onClick={async () => { setBusy(true); setErr(""); try { const x = await api<{ name: string; note?: string }>("/api/ai", "POST", { key: q.trim() }); toast(x.note ?? tx("{0} 연결 완료!", [x.name])); setQ(""); reload(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? tx("확인하는 중…") : tx("이 키로 알아서 연결하기")}</button>
        {err && <div className="notice">{err}</div>}</> : <>
        <div className="plgrid">{r?.items.map((i) => { const on = list.some((c) => c.base_url === i.base); return <button key={i.id} className="plopt" onClick={() => onPick(i)}><b>{tx(i.name)}</b><small className="plurl">{i.models[0] ?? hostOf(i.base)}</small><i>{on ? tx("연결됨") : i.id === "ollama" || i.id === "lmstudio" ? tx("내 컴퓨터 · 무료") : i.free.length ? tx("무료 모델 있음") : tx("유료 키")}</i></button>; })}</div>
        {r && !r.items.length && <small className="muted">{tx("목록에 없어요. 그 AI의 주소를 알면 바로 연결할 수 있어요.")}</small>}
        <button className="btn ghost small" style={{ justifySelf: "start" }} onClick={() => onPick("address")}><Icon name="link" size={15} />{tx("주소로 바로 연결하기")}</button>
        {r && <small className="muted">{tx("AI 회사 {0}곳에서 찾아요. 여기 없는 이름이면 최신 목록에서 한 번 더 찾아요.", [r.total])}</small>}</>}
    </div>
  );
}
const hostOf = (u: string) => { try { return new URL(u).host; } catch { return u; } };

/** 고른 AI (또는 주소) 하나 연결하기 */
function AnyAI({ item, onBack, onDone }: { item: Item | null; onBack: () => void; onDone: (m: string) => void }) {
  const home = !!item && /localhost/.test(item.base);
  const [f, setF] = useState({ base_url: "", key: "", model: "", label: "" }), [paid, setPaid] = useState(item ? !home && !item.free.length : true);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <div className="card aiguide">
      <div className="row"><button className="iconbtn" aria-label={tx("뒤로")} onClick={onBack}><Icon name="back" /></button><b style={{ fontSize: 18 }}>{item ? tx(item.name) : tx("주소로 바로 연결하기")}</b></div>
      {home ? <ol><li>{tx("{0} 프로그램을 켜고, 쓸 모델을 하나 받아 두세요.", [tx(item!.name)])}</li><li>{tx("키는 비워 두고 [연결하기]를 누르면 끝이에요. 요금은 없어요.")}</li></ol>
        : item ? <ol><li>{tx("이 회사 사이트에서 API 키를 만들어 복사해요.")} {item.doc && <a href={item.doc} target="_blank" rel="noopener noreferrer">{tx("안내 문서 열기")}<Icon name="external" size={12} /></a>}</li><li>{tx("아래에 붙여 넣어요. 어떤 모델을 쓸지는 알아서 골라 드려요.")}</li></ol>
        : <ol><li>{tx("그 AI의 안내 문서에서 ‘OpenAI 호환 주소’ 또는 ‘Base URL’을 찾아 적어요.")}</li><li>{tx("대충 적어도 돼요. 맞는 자리를 알아서 찾아봐요.")}</li></ol>}
      <form className="grid" style={{ gap: 8 }} onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr("");
        try {
          const r = await api<{ name: string; note?: string }>("/api/ai", "POST", { ...(item ? { catalog: item.id } : { provider: "custom", base_url: f.base_url.trim(), label: f.label.trim() || undefined }), key: f.key.trim(), model: f.model.trim() || undefined, paid });
          onDone(r.note ?? tx("{0} 연결 완료! 이제 팀장들이 진짜 AI로 일해요.", [r.name]));
        } catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
      }}>
        {!item && <><label className="field">{tx("주소")}<input className="input" value={f.base_url} onChange={(e) => { setF({ ...f, base_url: e.target.value }); if (/localhost|127\.0\.0\.1/.test(e.target.value)) setPaid(false); }} placeholder="https://api.example.com/v1" spellCheck={false} /></label>
          <label className="field">{tx("이름")} <small>{tx("선택")}</small><input className="input" value={f.label} maxLength={60} onChange={(e) => setF({ ...f, label: e.target.value })} /></label></>}
        <label className="field">{tx("키 붙여 넣기")} {(home || !item) && <small>{tx("없으면 비워 두기")}</small>}<input className="input" type="password" autoComplete="off" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} /></label>
        <label className="field">{tx("모델 이름")} <small>{tx("비워 두면 알아서 골라요")}</small><input className="input" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder={item?.models[0] ? tx("예: {0}", [item.models[0]]) : tx("예: qwen3:8b")} spellCheck={false} /></label>
        {!home && <label className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} style={{ marginTop: 4 }} /><span>{tx("쓴 만큼 요금이 나오는 키예요")}<br /><small className="muted">{paid ? tx("무료 AI를 먼저 쓰고, 모자랄 때만 이 키를 써요.") : item?.free.length ? tx("이 회사의 무료 모델만 골라서 써요.") : tx("다른 무료 AI와 똑같이 번갈아 써요.")}</small></span></label>}
        {item && <small className="muted plurl">{tx("키를 보내는 곳: {0}", [item.base])}</small>}
        {item && !home && <small className="muted">{tx("이 목록은 공개 자료(models.dev)에서 왔어요. 잘 모르는 회사라면 믿을 수 있는 곳인지 먼저 확인하세요.")}</small>}
        {err && <div className="notice">{err}</div>}
        <button className="btn yellow big" disabled={busy || (!item && !f.base_url.trim()) || (!!item && !home && f.key.trim().length < 6)}>{busy ? tx("확인하는 중…") : tx("연결하기")}</button>
      </form>
    </div>
  );
}

/** 어려운 일·보통·쉬운 일에 어떤 모델을 쓸지 직접 고르기 */
function Models({ c, onDone }: { c: Conn; onDone: (m: string) => void }) {
  const [all, setAll] = useState<string[] | null>(null);
  const [m, setM] = useState({ reasoning: c.models.reasoning?.[0] ?? "", coding: c.models.coding?.[0] ?? "", light: c.models.light?.[0] ?? "" });
  const [paid, setPaid] = useState(c.paid);
  useEffect(() => { api<{ models: string[] }>(`/api/ai/${c.id}`).then((r) => setAll(r.models)).catch(() => setAll([])); }, [c.id]);
  const rows: ["reasoning" | "coding" | "light", string][] = [["reasoning", tx("어려운 일 (조사, 계획)")], ["coding", tx("보통 (만들기, 검수)")], ["light", tx("쉬운 일 (정리, 짧은 글)")]];
  return (
    <form className="grid" style={{ gap: 8, width: "100%" }} onSubmit={async (e) => { e.preventDefault(); try { await api(`/api/ai/${c.id}`, "PATCH", { models: m, ...(c.provider === "custom" ? { paid } : {}) }); onDone(tx("모델을 바꿨어요. [되는지 확인]을 눌러 보세요.")); } catch (e2) { onDone((e2 as Error).message); } }}>
      <datalist id={`m-${c.id}`}>{all?.map((x) => <option key={x} value={x} />)}</datalist>
      {rows.map(([k, l]) => <label key={k} className="field">{l}<input className="input" list={`m-${c.id}`} value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} onFocus={(e) => e.target.select()} spellCheck={false} /></label>)}
      <small className="muted">{all === null ? tx("모델 목록을 불러오는 중…") : all.length ? tx("쓸 수 있는 모델 {0}개. 칸을 지우고 누르면 목록이 나와요.", [all.length]) : tx("모델 목록을 받지 못했어요. 이름을 직접 적어 주세요.")}</small>
      {c.provider === "custom" && <label className="row"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />{tx("쓴 만큼 요금이 나오는 키예요")}</label>}
      <button className="btn small" disabled={!m.reasoning.trim() || !m.coding.trim() || !m.light.trim()}>{tx("저장")}</button>
    </form>
  );
}
