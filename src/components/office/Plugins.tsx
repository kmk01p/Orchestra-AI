"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { api, CopyButton, Drawer, Tip } from "../ui";
import { FEATURED, type Featured, type PluginRow, type WriteMode } from "@/lib/plugins/types";

/**
 * 플러그인 — 캔바·노션·내 위키 폴더 같은 바깥 도구를 팀에 붙인다 (MCP).
 * 준비해 둔 것 누르기 · 이름으로 찾기 · 주소 넣기. 읽기는 알아서, 만들기·바꾸기는 결재를 받고.
 */
type Row = Omit<PluginRow, "tools"> & { tools: { name: string; description: string; write: boolean }[] };
type Found = { name: string; from: string; what: string; url: string };
type Pick = { name: string; url: string; what?: string; from?: string; how: Featured["how"]; note?: string; help?: string };
type Result = { id: string; tools?: number; next?: string; need_client?: boolean; redirect?: string };

const GROUP = trDeep({ make: "디자인과 만들기", know: "문서와 지식", work: "일 관리", dev: "개발" });
const HOW = trDeep({ open: "바로 연결", login: "로그인", token: "토큰", app: "로그인 · 조건 있음" });
const LIST = trDeep(FEATURED) as Featured[];
const MODES: { v: WriteMode; t: string; d: string }[] = trDeep([
  { v: "ask" as WriteMode, t: "결재 받고 하기", d: "만들거나 바꾸기 전에 늘 여쭤봐요" },
  { v: "off" as WriteMode, t: "읽기만", d: "자료를 찾아 읽기만 해요" },
  { v: "auto" as WriteMode, t: "바로 하기", d: "여쭤보지 않고 바로 만들어요. 지우기나 결제는 이때도 결재를 받아요" },
]);

export function PluginsDrawer({ onClose, toast, onWiki, start }: { onClose: () => void; toast: (m: string) => void; onWiki: () => void; start?: "custom" }) {
  const [list, setList] = useState<Row[] | null>(null);
  const [local, setLocal] = useState(false);
  const [redirect, setRedirect] = useState("");
  const [view, setView] = useState<null | "custom" | "program" | Pick>(start ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const load = () => api<{ plugins: Row[]; local: boolean; redirect: string }>("/api/plugins").then((r) => { setList(r.plugins); setLocal(r.local); setRedirect(r.redirect); return r.plugins; }).catch(() => { setList((l) => l ?? []); return [] as Row[]; });
  useEffect(() => { load(); }, []);
  // 로그인하고 돌아오는 것을 기다리는 동안 몇 초마다 다시 본다
  const waiting = !!list?.some((p) => p.status === "login");
  useEffect(() => { if (!waiting) return; const t = setInterval(load, 4000); return () => clearInterval(t); }, [waiting]);
  const done = (m: string) => { toast(m); setView(null); load(); };

  return (
    <Drawer title={tx("플러그인")} onClose={onClose}
      tip={tx("팀이 쓸 수 있는 바깥 도구를 붙여요. 팀장에게 \"캔바에서 전단지 만들어 줘\", \"위키에서 찾아보고 써 줘\"처럼 말하면 돼요. 찾아 읽는 것은 알아서 하고, 만들거나 바꾸는 것은 결재를 받고 해요.")}>
      {list === null ? <p className="muted">{tx("불러오는 중…")}</p> : view ? (
        <div className="card stack">
          <div className="row"><button className="iconbtn" aria-label={tx("뒤로")} onClick={() => setView(null)}><Icon name="back" /></button>
            <b style={{ fontSize: 18 }}>{view === "program" ? tx("내 컴퓨터 프로그램") : view === "custom" ? tx("주소로 연결하기") : view.name}</b></div>
          {view === "program" ? <ProgramForm done={done} /> : <RemoteForm pick={view === "custom" ? null : view} redirect={redirect} done={done} reload={load} />}
        </div>
      ) : (
        <>
          {list.length > 0 && <div className="grid" style={{ gap: 8 }}>
            <b>{tx("연결한 플러그인")}</b>
            {list.map((p) => <Connected key={p.id} p={p} open={open === p.id} setOpen={(o) => setOpen(o ? p.id : null)} reload={load} toast={toast} redirect={redirect} />)}
          </div>}
          <div className="aipick">
            <b>{tx("팀의 지식 창고")}</b>
            <button className="aiopt" onClick={onWiki}><span className="mono"><Icon name="book" size={18} /></span>
              <span style={{ display: "grid", textAlign: "left" }}><b>{tx("LLM 위키")}</b><small className="muted">{list.some((p) => p.kind === "folder") ? tx("연결됨 · 팀이 찾아 읽고, 끝난 일을 남겨요") : tx("팀이 찾아 읽고, 끝난 일을 글로 남기는 위키예요")}</small></span><Icon name="chevron" size={18} /></button>
          </div>
          <Finder onPick={(f) => setView({ ...f, how: "open" })} />
          {(["make", "know", "work", "dev"] as const).map((g) => (
            <div key={g} className="aipick">
              <b>{GROUP[g]}</b>
              <div className="plgrid">{LIST.filter((f) => f.group === g).map((f) => {
                const on = list.find((p) => p.config.url === f.url);
                return <button key={f.id} className="plopt" disabled={!!on && on.status === "ready"} onClick={() => setView(f)}><b>{f.name}</b><small>{f.what}</small><i>{on?.status === "ready" ? tx("연결됨") : HOW[f.how]}</i></button>;
              })}</div>
            </div>
          ))}
          <div className="row">
            <button className="btn ghost small" onClick={() => setView("custom")}><Icon name="link" size={15} />{tx("주소로 연결하기")}</button>
            {local && <button className="btn ghost small" onClick={() => setView("program")}><Icon name="code" size={15} />{tx("내 컴퓨터 프로그램 연결")}</button>}
          </div>
          <small className="muted">{tx("플러그인은 MCP라는 공통 약속을 써요. 여기 없는 도구도 ‘MCP 주소’가 있으면 연결할 수 있어요.")}</small>
        </>
      )}
    </Drawer>
  );
}

function Finder({ onPick }: { onPick: (f: Found) => void }) {
  const [q, setQ] = useState(""), [r, setR] = useState<{ items: Found[]; offline?: boolean } | null>(null), [busy, setBusy] = useState(false);
  return (
    <form className="aipick" onSubmit={async (e) => { e.preventDefault(); if (q.trim().length < 2) return; setBusy(true); setR(await api<{ items: Found[]; offline?: boolean }>(`/api/plugins/search?q=${encodeURIComponent(q.trim())}`).catch(() => ({ items: [], offline: true }))); setBusy(false); }}>
      <b>{tx("이름으로 찾기")}</b>
      <div className="row" style={{ flexWrap: "nowrap" }}><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("예: slack, calendar, stripe")} aria-label={tx("플러그인 찾기")} /><button className="btn" disabled={busy || q.trim().length < 2}><Icon name="search" size={16} />{busy ? tx("찾는 중…") : tx("찾기")}</button></div>
      {r && !r.items.length && <small className="muted">{r.offline ? tx("지금은 목록을 불러올 수 없어요. 주소를 알면 [주소로 연결하기]로 붙일 수 있어요.") : tx("찾지 못했어요. 영어 이름으로 찾아보거나, 주소를 알면 [주소로 연결하기]를 눌러 주세요.")}</small>}
      {r?.items.map((f) => <button type="button" key={f.url} className="aiopt" onClick={() => onPick(f)}><span style={{ display: "grid", textAlign: "left", minWidth: 0 }}><b>{f.name}</b><small className="muted">{f.what}</small><small className="muted plurl">{f.from} · {f.url}</small></span><Icon name="chevron" size={18} /></button>)}
      {!!r?.items.length && <small className="muted">{tx("누구나 올릴 수 있는 공개 목록이에요. 만든 곳과 주소가 진짜인지 꼭 확인하고 연결하세요.")}</small>}
    </form>
  );
}

/** 로그인이 필요한 곳: 로그인하러 가기 · 미리 등록해야 하는 곳이면 클라이언트 ID 받기 */
function LoginStep({ res, redirect, onClient, help, waiting }: { res: Result; redirect: string; onClient: (id: string, secret: string) => void; help?: string; waiting: boolean }) {
  const [id, setId] = useState(""), [sec, setSec] = useState("");
  if (res.next) return (
    <div className="stack">
      <p style={{ margin: 0 }}>{tx("이 도구에 로그인하면 연결이 끝나요. 새 창에서 로그인하고 [허용]을 누른 뒤 돌아오세요.")}</p>
      <a className="btn yellow big" href={res.next} target="_blank" rel="noopener noreferrer"><Icon name="external" size={18} />{tx("로그인하러 가기")}</a>
      {waiting && <small className="muted">{tx("로그인이 끝나면 여기에 저절로 나타나요.")}</small>}
    </div>);
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onClient(id.trim(), sec.trim()); }}>
      <div className="notice">{tx("이곳은 미리 등록한 앱만 로그인할 수 있어요. 그 회사의 개발자 화면에서 앱을 하나 만들고, 아래 주소를 ‘돌아올 주소(Redirect URL)’에 넣은 뒤 받은 ID를 적어 주세요.")}</div>
      {help && <a href={help} target="_blank" rel="noopener noreferrer">{tx("개발자 화면 열기")}<Icon name="external" size={12} /></a>}
      <div className="row" style={{ flexWrap: "nowrap" }}><code className="codeline">{res.redirect ?? redirect}</code><CopyButton text={res.redirect ?? redirect} /></div>
      <label className="field">{tx("클라이언트 ID")}<input className="input" value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" spellCheck={false} /></label>
      <label className="field">{tx("클라이언트 시크릿")} <small>{tx("받았을 때만")}</small><input className="input" type="password" value={sec} onChange={(e) => setSec(e.target.value)} autoComplete="new-password" /></label>
      <button className="btn yellow" disabled={!id.trim()}>{tx("로그인 이어서 하기")}</button>
    </form>);
}

function RemoteForm({ pick, redirect, done, reload }: { pick: Pick | null; redirect: string; done: (m: string) => void; reload: () => Promise<Row[]> }) {
  const [f, setF] = useState({ name: pick?.name ?? "", url: pick?.url ?? "", token: "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [res, setRes] = useState<Result | null>(null);
  const [withToken, setWithToken] = useState(pick?.how === "token");
  const send = async (extra: object = {}) => {
    setBusy(true); setErr("");
    let name = f.name.trim(); if (!name) { try { name = new URL(/^https?:/i.test(f.url) ? f.url : `https://${f.url}`).hostname.replace(/^(mcp|www|api)\./, ""); } catch { name = f.url.slice(0, 40); } }
    try {
      const r = await api<Result>("/api/plugins", "POST", { kind: "remote", name, url: f.url.trim(), token: withToken && f.token.trim() ? f.token.trim() : undefined, ...extra });
      if (r.tools) return done(tx("{0} 연결 완료! 도구 {1}개를 쓸 수 있어요.", [name, r.tools]));
      setRes(r);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  // 로그인을 마치고 돌아왔는지 본다
  const fin = useRef(done); fin.current = done;
  useEffect(() => { if (!res?.next) return; const t = setInterval(async () => { const p = (await reload()).find((x) => x.id === res.id); if (p?.status === "ready") { clearInterval(t); fin.current(tx("{0} 연결 완료! 도구 {1}개를 쓸 수 있어요.", [p.name, p.tools.length])); } else if (p?.last_error) setErr(p.last_error); }, 3000); return () => clearInterval(t); }, [res]); // eslint-disable-line react-hooks/exhaustive-deps
  if (res) return <div className="stack"><LoginStep res={res} redirect={redirect} help={pick?.help} waiting onClient={(client_id, s) => send({ client_id, client_secret: s || undefined })} />{err && <div className="notice">{err}</div>}</div>;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {pick ? <><p style={{ margin: 0 }}>{pick.what}</p><small className="muted plurl">{pick.url}</small>{pick.note && <div className="notice">{pick.note}</div>}</> : <>
        <label className="field">{tx("MCP 주소")}<input className="input" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://mcp.example.com/mcp" spellCheck={false} /></label>
        <label className="field">{tx("이름")} <small>{tx("선택 · 팀장에게 부를 이름")}</small><input className="input" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></label></>}
      {withToken ? <label className="field">{tx("토큰 붙여 넣기")}<input className="input" type="password" autoComplete="off" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} /></label>
        : <button type="button" className="linkbtn" onClick={() => setWithToken(true)}>{tx("토큰(키)이 있어요")}</button>}
      {pick?.how === "token" && pick.help && <a href={pick.help} target="_blank" rel="noopener noreferrer">{tx("토큰 만들러 가기")}<Icon name="external" size={12} /></a>}
      {err && <div className="notice">{err}</div>}
      <small className="muted">{tx("연결하면 팀이 일할 때 부탁 내용의 일부가 이 도구로 전해져요. 믿을 수 있는 곳만 연결하세요. 토큰과 로그인 정보는 잠가서 저장해요.")}</small>
      <button className="btn yellow big" disabled={busy || !f.url.trim() || (withToken && pick?.how === "token" && !f.token.trim())}>{busy ? tx("연결하는 중…") : tx("연결하기")}</button>
    </form>
  );
}

export function FolderForm({ done, fresh }: { done: (m: string) => void; fresh: boolean }) {
  const [at, setAt] = useState<{ path: string; up: string | null; items: { name: string; path: string }[]; notes: number } | null>(null);
  const [name, setName] = useState(tx("내 위키")), [auto, setAuto] = useState(true), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = (p?: string) => api<NonNullable<typeof at>>(`/api/plugins/folders${p ? `?path=${encodeURIComponent(p)}` : ""}`).then((r) => { setAt(r); setErr(""); }).catch((e) => setErr((e as Error).message));
  useEffect(() => { go(); }, []);
  return (
    <div className="stack">
      <p style={{ margin: 0 }}>{fresh ? tx("위키를 어디에 만들까요? 고른 곳에 새 폴더가 하나 생겨요.") : tx("글(.md, .txt)이 들어 있는 폴더를 고르세요. 팀은 이 폴더 안의 글만 읽어요.")}</p>
      {at && <><div className="row" style={{ flexWrap: "nowrap" }}><button type="button" className="btn ghost small" disabled={!at.up} onClick={() => go(at.up!)}><Icon name="back" size={14} />{tx("위로")}</button><code className="codeline" title={at.path}>{at.path}</code></div>
        <div className="folders">{at.items.map((d) => <button type="button" key={d.path} onClick={() => go(d.path)}><Icon name="box" size={15} />{d.name}</button>)}{!at.items.length && <small className="muted">{tx("이 안에는 폴더가 없어요")}</small>}</div>
        {!fresh && <small className="muted">{at.notes ? tx("이 폴더에 글이 {0}개 있어요.", [at.notes]) : tx("이 폴더 바로 아래에는 글이 없어요. (안쪽 폴더에 있으면 괜찮아요)")}</small>}</>}
      <label className="field">{tx("이름")}<input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
      <label className="row" style={{ flexWrap: "nowrap" }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /><span>{tx("끝난 일을 저절로 위키에 남기기")}<small className="muted" style={{ display: "block" }}>{tx("새 글만 만들고, 있던 글은 고치거나 지우지 않아요")}</small></span></label>
      {err && <div className="notice">{err}</div>}
      <button className="btn yellow big" disabled={busy || !at || !name.trim()} onClick={async () => { setBusy(true); try { await api("/api/plugins", "POST", { kind: "folder", name: name.trim(), path: at!.path, autosave: auto, ...(fresh ? { create: name.trim() } : {}) }); done(fresh ? tx("새 위키를 만들고 연결했어요") : tx("위키 폴더를 연결했어요")); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{fresh ? tx("여기에 만들기") : tx("이 폴더 연결하기")}</button>
    </div>
  );
}

/** 다른 AI 프로그램에 넣는 연결 설정(JSON)을 붙여 넣으면 이름·명령·환경 변수로 나눠 채운다 */
function readConfig(text: string): { name: string; command: string; env: string } | null {
  try {
    let j = JSON.parse(text.trim().replace(/^[^{]*/, "").replace(/[^}]*$/, "")), name = "";
    j = j.mcpServers ?? j.mcp_servers ?? j;
    if (typeof j.command !== "string") { name = Object.keys(j)[0] ?? ""; j = j[name]; }
    if (typeof j?.command !== "string") return null;
    const q = (x: string) => (/\s/.test(x) ? `"${x}"` : x);
    return { name, command: [j.command, ...(Array.isArray(j.args) ? j.args : [])].map((x) => q(String(x))).join(" "), env: Object.entries(j.env ?? {}).map(([k, v]) => `${k}=${v}`).join("\n") };
  } catch { return null; }
}
export function ProgramForm({ done, llmwiki }: { done: (m: string) => void; llmwiki?: boolean }) {
  const [paste, setPaste] = useState(""), [f, setF] = useState({ name: llmwiki ? "LLM Wiki" : "", command: "", env: "" }), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      const env = Object.fromEntries(f.env.split("\n").map((l) => l.trim()).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
      try { const r = await api<Result>("/api/plugins", "POST", { kind: "local", name: f.name.trim(), command: f.command.trim(), ...(Object.keys(env).length ? { env } : {}) }); done(tx("{0} 연결 완료! 도구 {1}개를 쓸 수 있어요.", [f.name.trim(), r.tools ?? 0])); }
      catch (e2) { setErr((e2 as Error).message); } finally { setBusy(false); }
    }}>
      {llmwiki ? <ol className="muted" style={{ margin: 0, paddingInlineStart: 20 }}><li>{tx("LLM Wiki 앱의 설정(Settings) › API + MCP 에서 두 가지를 모두 켜요.")}</li><li>{tx("거기에 나오는 MCP 설정을 복사해 아래에 붙여 넣어요.")}</li><li>{tx("앱이 켜져 있는 동안 팀이 찾아 읽어요. 저장까지 하려면 [있는 폴더 연결]도 해 주세요.")}</li></ol>
        : <p style={{ margin: 0 }}>{tx("MCP 프로그램의 설명서에 있는 실행 명령을 그대로 적어요.")}</p>}
      <label className="field">{tx("설정 붙여 넣기")} <small>{tx("{0}로 시작하는 글이면 아래 칸을 저절로 채워요", ["{ \"mcpServers\": …"])}</small><textarea className="textarea" rows={3} value={paste} spellCheck={false} onChange={(e) => { setPaste(e.target.value); const c = readConfig(e.target.value); if (c) { setF({ ...c, name: llmwiki ? f.name : c.name || f.name }); setSure(false); } }} /></label>
      <label className="field">{tx("이름")}<input className="input" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="field">{tx("실행 명령")}<input className="input" value={f.command} onChange={(e) => { setF({ ...f, command: e.target.value }); setSure(false); }} placeholder="npx -y some-mcp-server" spellCheck={false} /></label>
      <label className="field">{tx("환경 변수")} <small>{tx("필요할 때만 · 한 줄에 이름=값")}</small><textarea className="textarea" rows={2} value={f.env} onChange={(e) => setF({ ...f, env: e.target.value })} spellCheck={false} /></label>
      <div className="notice">{tx("이 명령은 내 컴퓨터에서 내 권한으로 실제로 실행돼요. 만든 곳을 믿을 수 있을 때만 연결하세요.")}</div>
      <label className="row"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />{tx("믿을 수 있는 프로그램이에요")}</label>
      {err && <div className="notice">{err}</div>}
      <button className="btn yellow big" disabled={busy || !sure || !f.name.trim() || !f.command.trim()}>{busy ? tx("켜 보는 중…") : tx("연결하기")}</button>
    </form>
  );
}

function Connected({ p, open, setOpen, reload, toast, redirect }: { p: Row; open: boolean; setOpen: (o: boolean) => void; reload: () => unknown; toast: (m: string) => void; redirect: string }) {
  const [busy, setBusy] = useState(false), [res, setRes] = useState<Result | null>(null);
  const act = async (fn: () => Promise<unknown>, m?: string) => { setBusy(true); try { await fn(); if (m) toast(m); } catch (e) { toast((e as Error).message); } finally { setBusy(false); reload(); } };
  const check = () => act(async () => { const r = await api<Result>(`/api/plugins/${p.id}`, "POST"); if (r.tools) toast(tx("{0} 잘 돼요. 도구 {1}개", [p.name, r.tools])); else { setRes(r); setOpen(true); } });
  return (
    <div className={`aiconn plug ${p.enabled ? "" : "off"}`}>
      <div style={{ display: "grid", gap: 2, minWidth: 0, flex: 1 }}>
        <b className="row" style={{ gap: 8 }}><span className={`stat ${p.last_error ? "bad" : p.status === "ready" && p.enabled ? "ok" : ""}`} />{p.name}</b>
        <small className="muted plurl">{p.kind === "folder" ? p.config.path : p.kind === "local" ? [p.config.command, ...(p.config.args ?? [])].join(" ") : p.config.url}</small>
        {p.status === "login" ? <small className="warn-t">{tx("로그인이 남았어요")}</small> : <small className="muted">{tx("도구 {0}개 · {1}", [p.tools.length, MODES.find((m) => m.v === p.write_mode)?.t ?? ""])}</small>}
        {p.last_error && <small className="warn-t">{tx("최근 문제: {0}", [p.last_error.slice(0, 160)])}</small>}
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn ghost small" disabled={busy} onClick={check}>{busy ? tx("확인하는 중…") : p.status === "login" ? tx("로그인하기") : tx("되는지 확인")}</button>
        <button className="btn ghost small" onClick={() => setOpen(!open)}>{open ? tx("접기") : tx("설정")}</button>
      </div>
      {open && <div className="stack" style={{ width: "100%" }}>
        {res && p.status === "login" && <LoginStep res={res} redirect={redirect} help={FEATURED.find((f) => f.url === p.config.url)?.help} waiting onClient={(client_id, s) => act(async () => setRes(await api<Result>("/api/plugins", "POST", { kind: "remote", name: p.name, url: p.config.url, client_id, client_secret: s || undefined })))} />}
        {p.tools.some((t) => t.write) && <div className="stack" style={{ gap: 6 }}><b>{tx("만들기와 바꾸기")}</b>
          <div className="chips">{MODES.map((m) => <button key={m.v} className={`chip ${p.write_mode === m.v ? "on" : ""}`} disabled={busy} onClick={() => act(() => api(`/api/plugins/${p.id}`, "PATCH", { write_mode: m.v }), m.d)}>{m.t}</button>)}</div>
          <small className="muted">{MODES.find((m) => m.v === p.write_mode)?.d}</small></div>}
        {p.kind === "folder" && <label className="row" style={{ flexWrap: "nowrap" }}><input type="checkbox" checked={!!p.config.autosave} disabled={busy} onChange={(e) => { const on = e.target.checked; act(() => api(`/api/plugins/${p.id}`, "PATCH", { autosave: on }), on ? tx("이제 끝난 일을 위키에 남겨요") : tx("이제 부탁할 때만 저장해요")); }} /><span>{tx("끝난 일을 저절로 위키에 남기기")}<small className="muted" style={{ display: "block" }}>{tx("새 글만 만들고, 있던 글은 고치거나 지우지 않아요")}</small></span></label>}
        {!!p.tools.length && <details className="plan"><summary>{tx("쓸 수 있는 도구 {0}개", [p.tools.length])}</summary>{p.tools.map((t) => <div key={t.name}><b>{t.name}</b> <small className={t.write ? "warn-t" : "muted"}>{t.write ? tx("만들기·바꾸기") : tx("읽기")}</small><small className="muted" style={{ display: "block" }}>{tx(t.description.slice(0, 160))}</small></div>)}</details>}
        <div className="row"><button className="btn ghost small" disabled={busy} onClick={() => act(() => api(`/api/plugins/${p.id}`, "PATCH", { enabled: !p.enabled }), p.enabled ? tx("잠시 껐어요") : tx("다시 켰어요"))}>{p.enabled ? tx("끄기") : tx("켜기")}</button>
          <button className="btn plain small" disabled={busy} onClick={() => act(() => api(`/api/plugins/${p.id}`, "DELETE"), tx("연결을 끊었어요"))}>{tx("연결 끊기")}</button></div>
      </div>}
    </div>
  );
}
