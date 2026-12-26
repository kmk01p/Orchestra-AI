"use client";
import { useCallback, useEffect, useState } from "react";
import { tx } from "@/lib/i18n";
import { KINDS, type KindId } from "@/lib/org/kinds";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { LangButton } from "../Lang";
import { Logo } from "../TopNav";
import { api, go, Modal } from "../ui";
import { LocalAIBanner } from "../LocalAI";
import { Tour, tourSeen, type TourStep } from "../office/Tour";
import { DocViewer } from "../office/Drawers";
import { stepState, timeAgo, type Task } from "../office/types";

/**
 * 프로젝트 목록 (앱의 첫 화면)
 * 왼쪽 목록에서 고르면 오른쪽에 그 프로젝트의 정보가 보이고, 바로 일을 맡기거나 들어가서 작업한다.
 */
export type Project = {
  id: string; name: string; kind: KindId; goal: string; created_at: string; last_activity: string; current: boolean; ready: boolean;
  lead: string | null; lead_avatar: number | null; members: number; open_tasks: number; done_tasks: number; approvals: number;
};
type Detail = Project & {
  team: { id: string; name: string; field: string | null; mission: string; avatar: number; role: "lead" | "member" }[];
  tasks: { id: string; title: string; status: string; owner: string }[];
  results: { id: string; title: string; owner: string; updated_at: string }[];
  files: number; routines: number;
};
export const KIND_ICON: Record<KindId, string> = { company: "shop", university: "school", teamwork: "flag", studio: "film", community: "users", personal: "heart" };
/** 저장된 한국어 기본값(분야·하는 일)을 화면 언어로 */
const t = (s: string | null) => (s ? tx(s) : "");

export function Projects() {
  const [list, setList] = useState<Project[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(true);

  const load = useCallback(async () => {
    const r = await api<{ projects: Project[] }>("/api/projects");
    setList(r.projects);
    setSel((s) => (s && r.projects.some((p) => p.id === s) ? s : r.projects[0]?.id ?? null));
  }, []);
  useEffect(() => {
    load().catch((e) => { setErr((e as Error).message); setList([]); });
    api<{ local: boolean }>("/api/me").then((m) => setLocal(m.local)).catch(() => {});
  }, [load]);

  async function run(fn: () => Promise<void>) {
    setErr(""); setBusy(true);
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  // 팀이 있는 프로젝트가 생긴 뒤 목록에 처음 돌아왔을 때 한 번만 설명한다
  const [tour, setTour] = useState(false);
  const guide = list?.find((p) => p.ready);
  const hasGuide = !!guide;
  useEffect(() => { if (hasGuide && !tourSeen("orchestra.tour21.projects")) setTour(true); }, [hasGuide]);
  const pick = () => { if (guide && sel !== guide.id) setSel(guide.id); };
  const page = tx("내 프로젝트");
  const steps: TourStep[] = [
    { page, at: ".projlist", title: tx("프로젝트가 모두 여기에 있어요"), text: tx("누르면 옆에 정보가 보여요. 프로젝트마다 팀, 대화, 파일이 따로라서 서로 섞이지 않아요."), go: pick },
    { page, at: ".projask", title: tx("들어가지 않고도 일을 준비해요"), text: tx("예시를 고르거나 직접 적으면 대화방 입력칸에 그대로 옮겨져요. 확인하고 보내면 돼요."), go: pick },
    { page, at: ".projtools", title: tx("고치기, 새로 시작, 삭제"), text: tx("[새로 시작]은 팀은 두고 대화와 작업만 비워요. [프로젝트 삭제]는 전부 지워요. 둘 다 누르기 전에 한 번 더 물어봐요."), go: pick },
    { page, at: ".projhead .btn", title: tx("다른 일은 새 프로젝트로"), text: tx("목표가 다르면 프로젝트를 나눠 보세요. 연결한 AI는 그대로 이어서 써요."), go: pick },
  ];
  const create = () => run(async () => { await api("/api/projects", "POST"); go("/start"); });

  return (
    <div className="projpage">
      <header className="topnav">
        <Logo /><span className="spacer" /><LangButton />
        {hasGuide && <button className="iconbtn" onClick={() => setTour(true)} aria-label={tx("이 페이지 설명 보기")} title={tx("이 페이지 설명 보기")}><Icon name="help" /></button>}
        {!local && <button className="btn plain" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); go("/"); }}>{tx("로그아웃")}</button>}
      </header>
      <main className="wrap">
        {err && <p className="error" role="alert">{err}</p>}
        {list && <LocalAIBanner />}
        {!list ? <p className="muted">{tx("불러오는 중…")}</p> : !list.length ? (
          <Empty busy={busy} onCreate={create} />
        ) : (
          <>
            <div className="row projhead">
              <h1>{tx("내 프로젝트")}</h1><span className="spacer" />
              <button className="btn yellow" disabled={busy} onClick={create}><Icon name="plus" size={18} />{tx("새 프로젝트")}</button>
            </div>
            <div className="projgrid">
              <nav className="projlist" aria-label={tx("프로젝트 목록")}>
                {list.map((p) => (
                  <button key={p.id} className={`projitem ${sel === p.id ? "on" : ""}`} aria-current={sel === p.id} onClick={() => setSel(p.id)}>
                    <span className="fic"><Icon name={KIND_ICON[p.kind]} /></span>
                    <span className="pi"><b>{p.name}</b><small className="muted">{KINDS[p.kind].label} · {timeAgo(p.last_activity)}</small></span>
                    {p.approvals > 0 ? <span className="pill warn tiny">{tx("결재 {0}", [p.approvals])}</span> : !p.ready ? <span className="pill tiny">{tx("준비 중")}</span> : p.open_tasks > 0 ? <span className="pill acc tiny">{tx("진행 {0}", [p.open_tasks])}</span> : null}
                  </button>
                ))}
              </nav>
              {sel && <ProjectDetail key={sel} id={sel} onError={setErr} onChanged={load} />}
            </div>
          </>
        )}
      </main>
      {tour && guide && <Tour steps={steps} avatar={guide.lead_avatar ?? 5} name={guide.lead ?? ""} storeKey="orchestra.tour21.projects" onClose={() => setTour(false)} />}
    </div>
  );
}

function Empty({ onCreate, busy }: { onCreate: () => void; busy: boolean }) {
  return (
    <section className="projempty">
      <div className="teamfaces">{[0, 5, 2, 4, 6].map((n, i) => <span key={n} className={`tf ${i === 1 ? "lead" : ""}`}><Avatar n={n} /></span>)}</div>
      <h1>{tx("첫 프로젝트를 만들어 볼까요?")}</h1>
      <p className="muted">{tx("하고 싶은 일을 고르면 팀장 한 명과 팀원들이 꾸려져요. 팀장에게 말하면 팀이 나눠서 일하고, 결과를 가져와요.")}</p>
      <button className="btn yellow big" disabled={busy} onClick={onCreate}><Icon name="plus" size={18} />{tx("새 프로젝트")}</button>
    </section>
  );
}

function ProjectDetail({ id, onError, onChanged }: { id: string; onError: (m: string) => void; onChanged: () => Promise<void> }) {
  const [d, setD] = useState<Detail | null>(null);
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "edit" | "reset" | "delete">(null);
  const load = useCallback(() => api<Detail>(`/api/projects/${id}`).then(setD), [id]);
  useEffect(() => {
    load().catch((e) => onError((e as Error).message));
    const x = setInterval(() => load().catch(() => {}), 5000);
    return () => clearInterval(x);
  }, [load, onError]);
  if (!d) return <section className="projdetail card"><p className="muted">{tx("불러오는 중…")}</p></section>;
  const info = KINDS[d.kind];

  const enter = async (hash = "") => {
    setBusy(true); onError("");
    try {
      await api(`/api/projects/${id}/open`, "POST");
      if (ask.trim() && !hash) try { sessionStorage.setItem("orchestra.draft", ask.trim()); } catch { /* 무시 */ }
      go(d.ready ? `/office${hash}` : "/start");
    } catch (e) { onError((e as Error).message); setBusy(false); }
  };
  const openDoc = async (docId: string) => {
    try { await api(`/api/projects/${id}/open`, "POST"); setDoc(docId); } catch (e) { onError((e as Error).message); }
  };

  return (
    <section className="projdetail card" aria-label={d.name}>
      <div className="row">
        <span className="fic"><Icon name={KIND_ICON[d.kind]} /></span>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}><h2>{d.name}</h2><small className="muted">{info.label} · {tx("{0}에 만듦", [new Date(d.created_at).toLocaleDateString()])}</small></div>
        <button className="btn yellow" disabled={busy} onClick={() => enter()}>{d.ready ? tx("열기") : tx("이어서 만들기")}<Icon name="chevron" size={16} /></button>
      </div>

      {d.goal && <details className="projgoal" open><summary>{tx("목표")}</summary><p>{d.goal}</p></details>}

      {!d.ready ? <p className="notice soft">{tx("아직 팀을 만드는 중이에요. [이어서 만들기]를 누르면 하던 곳부터 시작해요.")}</p> : (
        <>
          <div className="projstats">
            <button onClick={() => enter("#work")}><b>{d.open_tasks}</b><small>{tx("진행 중")}</small></button>
            <button onClick={() => enter("#work")} className={d.approvals ? "warn" : ""}><b>{d.approvals}</b><small>{tx("결재 기다림")}</small></button>
            <button onClick={() => enter("#results")}><b>{d.done_tasks}</b><small>{tx("완료한 결과물")}</small></button>
            <button onClick={() => enter("#calendar")}><b>{d.routines}</b><small>{tx("반복 업무")}</small></button>
          </div>

          <form className="projask" onSubmit={(e) => { e.preventDefault(); enter(); }}>
            <label className="field">{tx("{0}에게 맡길 일", [d.lead])}
              <textarea className="input" rows={ask ? 6 : 2} maxLength={20000} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={tx("무엇을, 누구를 위해, 언제까지, 어떤 모양으로 받고 싶은지 적어 주세요")} />
            </label>
            <div className="chips">{info.asks.map((a) => <button type="button" key={a.t} className="chip" title={a.text} onClick={() => setAsk(a.text)}>{a.t}</button>)}</div>
            {ask.trim() && <button className="btn" disabled={busy}>{tx("대화방에서 확인하고 보내기")}</button>}
          </form>

          <div className="projcols">
            <div>
              <h3>{tx("팀")}</h3>
              {d.team.map((m) => <div key={m.id} className="projrow"><span className="mav small"><Avatar n={m.avatar} /></span><span><b>{m.name}</b><small className="muted">{m.role === "lead" ? info.words.lead : t(m.field)}</small></span></div>)}
            </div>
            <div>
              <h3>{tx("하는 중인 일")}</h3>
              {d.tasks.length ? d.tasks.map((x) => <div key={x.id} className="projrow"><span><b>{t(x.title)}</b><small className="muted">{x.owner} · {stepState({ ...x, dispatched: true, round_trips: 0 } as Task).label}</small></span></div>) : <p className="muted">{tx("지금은 하는 일이 없어요.")}</p>}
              <h3 style={{ marginTop: 18 }}>{tx("최근 결과물")}</h3>
              {d.results.length ? d.results.map((x) => <button key={x.id} className="projrow btnrow" onClick={() => openDoc(x.id)}><Icon name="book" size={18} /><span><b>{t(x.title)}</b><small className="muted">{x.owner} · {timeAgo(x.updated_at)}</small></span></button>) : <p className="muted">{tx("아직 결과물이 없어요.")}</p>}
            </div>
          </div>
        </>
      )}

      <div className="row projtools">
        <button className="btn plain small" onClick={() => setDialog("edit")}><Icon name="pencil" size={16} />{tx("이름·목표 고치기")}</button>
        {d.ready && <button className="btn plain small" onClick={() => setDialog("reset")}><Icon name="refresh" size={16} />{tx("새로 시작")}</button>}
        <button className="btn plain small bad" onClick={() => setDialog("delete")}><Icon name="trash" size={16} />{tx("프로젝트 삭제")}</button>
      </div>

      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
      {dialog === "edit" && <EditDialog d={d} onClose={() => setDialog(null)} onSaved={async () => { setDialog(null); await load(); await onChanged(); }} />}
      {dialog === "reset" && <ResetDialog d={d} onClose={() => setDialog(null)} onDone={async () => { setDialog(null); await load(); await onChanged(); }} />}
      {dialog === "delete" && <DeleteDialog d={d} onClose={() => setDialog(null)} onDone={async () => { setDialog(null); await onChanged(); }} />}
    </section>
  );
}

function EditDialog({ d, onClose, onSaved }: { d: Detail; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(d.name);
  const [goal, setGoal] = useState(d.goal);
  const [err, setErr] = useState("");
  return (
    <Modal onClose={onClose}>
      <h2>{tx("이름·목표 고치기")}</h2>
      <form style={{ display: "grid", gap: 14 }} onSubmit={async (e) => {
        e.preventDefault(); setErr("");
        try { await api(`/api/projects/${d.id}`, "PATCH", { name: name.trim(), ...(goal.trim().length >= 2 ? { goal: goal.trim() } : {}) }); await onSaved(); } catch (x) { setErr((x as Error).message); }
      }}>
        <label className="field">{tx("프로젝트 이름")}<input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">{tx("목표")}<textarea className="textarea" rows={8} value={goal} maxLength={1500} onChange={(e) => setGoal(e.target.value)} /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn yellow" disabled={!name.trim()}>{tx("저장")}</button>
      </form>
    </Modal>
  );
}

/** 새로 시작: 두 가지 방법 */
export function ResetDialog({ d, onClose, onDone }: { d: { id: string; name: string }; onClose: () => void; onDone: () => Promise<void> }) {
  const [team, setTeam] = useState<"keep" | "new">("keep");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Modal onClose={onClose}>
      <h2>{tx("‘{0}’ 새로 시작", [d.name])}</h2>
      <p style={{ margin: 0 }}>{tx("대화, 작업, 결과물, 회의, 반복 업무, 일정, 팀의 기억이 모두 지워져요. 되돌릴 수 없으니 필요한 결과물은 먼저 내려받아 주세요.")}</p>
      <p className="muted" style={{ margin: 0 }}>{tx("올려 둔 참고 파일과 연결한 AI는 그대로 남아요.")}</p>
      <div className="optlist" role="radiogroup">
        <button type="button" role="radio" aria-checked={team === "keep"} className={team === "keep" ? "on" : ""} onClick={() => setTeam("keep")}><b>{tx("지금 팀 그대로")}</b><small className="muted">{tx("같은 팀장과 팀원으로 빈 대화방에서 시작해요")}</small></button>
        <button type="button" role="radio" aria-checked={team === "new"} className={team === "new" ? "on" : ""} onClick={() => setTeam("new")}><b>{tx("팀도 다시 만들기")}</b><small className="muted">{tx("종류와 목표를 다시 정하고 새 팀을 추천받아요")}</small></button>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="row"><button className="btn ghost" onClick={onClose}>{tx("취소")}</button><span className="spacer" />
        <button className="btn danger" disabled={busy} onClick={async () => {
          setBusy(true); setErr("");
          try {
            await api(`/api/projects/${d.id}/reset`, "POST");
            if (team === "new") { await api(`/api/projects/${d.id}/open`, "POST"); go("/start?redo=1"); return; }
            await onDone();
          } catch (e) { setErr((e as Error).message); setBusy(false); }
        }}>{tx("모두 지우고 새로 시작")}</button></div>
    </Modal>
  );
}

function DeleteDialog({ d, onClose, onDone }: { d: Detail; onClose: () => void; onDone: () => Promise<void> }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // 일이 쌓인 프로젝트만 이름을 한 번 적게 한다 (빈 프로젝트는 바로)
  const guard = d.done_tasks + d.open_tasks > 0 || d.files > 0;
  return (
    <Modal onClose={onClose}>
      <h2>{tx("‘{0}’ 삭제", [d.name])}</h2>
      <p style={{ margin: 0 }}>{tx("이 프로젝트의 팀, 대화, 작업, 결과물, 올린 파일이 모두 지워지고 되돌릴 수 없어요. 다른 프로젝트는 그대로예요.")}</p>
      {guard && <label className="field">{tx("확인을 위해 프로젝트 이름을 적어 주세요")}<input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={d.name} /></label>}
      {err && <p className="error">{err}</p>}
      <div className="row"><button className="btn ghost" onClick={onClose}>{tx("취소")}</button><span className="spacer" />
        <button className="btn danger" disabled={busy || (guard && typed.trim() !== d.name.trim())} onClick={async () => {
          setBusy(true); setErr("");
          try { await api(`/api/projects/${d.id}`, "DELETE"); try { localStorage.removeItem(`orchestra.wizard.${d.id}`); } catch { /* 무시 */ } await onDone(); }
          catch (e) { setErr((e as Error).message); setBusy(false); }
        }}>{tx("프로젝트 삭제")}</button></div>
    </Modal>
  );
}
