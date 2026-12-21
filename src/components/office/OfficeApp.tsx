"use client";
import { LangDrawer } from "./LangDrawer";
import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { Logo } from "../TopNav";
import { Drawer, go } from "../ui";
import { CallScreen } from "./Call";
import { Icon } from "../Icon";
import { MemoryDrawer } from "./Memory";
import { FileList } from "../Files";
import { AIConnect } from "./AIConnect";
import { ConnectDrawer } from "./Connect";
import { MeetingModal, MeetingRoom, RecipesModal, RoutinesModal, SettingsModal } from "./Drawers";
import { LeadChat } from "./LeadChat";
import { Scene2D } from "./Scene";
import { Scene3D } from "./Scene3D";
import { HireModal, MemberSheet, TeamDrawer, TeamList } from "./Team";
import { ACTIVITY_LABEL, isOpen, localize, type OfficeState } from "./types";
import { WorkTab } from "./Work";
import { CalendarTab } from "./Calendar";

type Open = null | "team" | "meeting" | "hire" | "recipes" | "routines" | "me" | "safety" | "more" | "ai" | "memory" | "lang" | "files" | "connect";
type Tab = "chat" | "office" | "calendar" | "work";

/**
 * 메인 앱 (휴대폰 우선)
 * - 아래 탭: 대화(팀장과의 대화방, 첫 화면) · 오피스(3D 사무실) · 캘린더(기한·반복·일정) · 작업(진행·결재·결과물) · 더 보기
 * - 대표는 팀장 한 명하고만 이야기한다. 팀원은 팀장이 알아서 부른다.
 * - 1.5초마다 '지금 상황'을 받아 와서 화면과 아바타를 움직인다.
 */
export function OfficeApp() {
  const [st, setSt] = useState<OfficeState | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [member, setMember] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [tab, setTab] = useState<Tab>("chat");
  const [call, setCall] = useState(false);
  const [tip, setTip] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/office/state", { cache: "no-store" });
      if (r.status === 401) { go("/login"); return; }
      if (!r.ok) return;
      const j = (await r.json()) as OfficeState;
      if (!j.bots.some((b) => b.role === "lead" && b.status === "active")) { go("/start"); return; }
      setSt(localize(j));
    } catch { /* 잠깐 끊겨도 다음 차례에 다시 */ }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1500);
    try {
      if (!localStorage.getItem("orchestra.tip10")) setTip(true);
      setView((localStorage.getItem("orchestra.view") as "3d" | "2d") ?? "3d");
      const h = location.hash.slice(1);
      if (h === "office" || h === "work" || h === "calendar") setTab(h);
      // 카카오 로그인에서 돌아왔을 때
      const k = new URLSearchParams(location.search).get("kakao");
      if (k) {
        setOpen("connect");
        setToast(k === "ok" ? tx("카카오톡에 연결했어요. 내 카톡으로 확인 메시지를 보냈어요.") : k === "denied" ? tx("카카오 로그인을 취소했어요.") : tx("카카오 연결에 실패했어요. 키와 Redirect URI를 확인해 주세요."));
        history.replaceState(null, "", location.pathname + location.hash);
      }
    } catch { /* 저장소가 막힌 브라우저 */ }
    return () => clearInterval(t);
  }, [refresh]);

  const say = (m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
    refresh();
  };
  const goTab = (t: Tab) => { setOpen(null); setTab(t); try { history.replaceState(null, "", t === "chat" ? location.pathname : `#${t}`); } catch { /* 체험판 */ } };

  if (!st) return <div className="boot"><span className="spinner" />{tx("오피스를 여는 중…")}</div>;

  const kind = st.tenant.kind;
  const uni = kind === "university";
  const boss = uni ? tx("총장") : tx("대표");
  const lead = st.bots.find((b) => b.role === "lead" && b.status === "active")!;
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const pending = st.approvals.length;
  const ready = st.tasks.filter((t) => t.status === "queued" && !t.dispatched).length;
  // 오늘·내일이 기한인데 아직 안 끝난 일 (같이 맡긴 단계는 하나로)
  const dueSoon = new Set(st.tasks.filter((t) => t.due_at && isOpen(t) && new Date(t.due_at).getTime() < Date.now() + 2 * 86400000).map((t) => t.group_id ?? t.id)).size;
  const working = team.filter((b) => b.activity === "working").length;
  const closeTip = () => { setTip(false); try { localStorage.setItem("orchestra.tip10", "1"); } catch { /* 무시 */ } };
  const aiReady = !st.mock || (st.stats.ai ?? 0) > 0;

  const sceneProps = {
    kind, bots: st.bots, members: [], sessions: st.sessions, selected: member,
    onSelect: (id: string) => setMember(id), onBoss: () => goTab("work"), pendingApprovals: pending,
  };

  // 처음 해볼 일 (사용법을 몸으로 익히는 체크리스트)
  const missions: { done: boolean; t: string; d: string; go: () => void }[] = [
    { done: aiReady, t: tx("무료 AI 연결하기"), d: tx("키 하나 붙여 넣으면 진짜 AI가 일해요"), go: () => setOpen("ai") },
    { done: st.stats.tasks > 0, t: tx("팀장에게 일 맡기기"), d: tx("대화방 아래 예시 버튼 하나 누르기"), go: () => goTab("chat") },
    { done: st.stats.decided > 0, t: tx("결재하기"), d: tx("배포·발송 같은 일은 승인을 기다려요"), go: () => goTab("work") },
    { done: st.stats.meetings > 0, t: tx("팀 회의 열기"), d: tx("회의록과 후속 할 일이 자동으로"), go: () => (st.meeting ? setRoom(st.meeting.id) : setOpen("meeting")) },
    { done: st.stats.routines > 0, t: tx("반복 업무 예약"), d: tx("한 번 정하면 매주·매일 알아서 해요"), go: () => setOpen("routines") },
    { done: !!st.stats.profile, t: tx("내 정보 적기"), d: tx("팀이 나를 알고 일해요"), go: () => setOpen("me") },
  ];
  const doneN = missions.filter((m) => m.done).length;
  const missionCard = doneN < missions.length && (
    <details className="card missions" open={doneN < 2}>
      <summary className="row"><b>{tx("처음 해볼 일")}</b><span className="spacer" /><span className="pill">{doneN}/{missions.length}</span></summary>
      <div className="progress"><i style={{ width: `${(doneN / missions.length) * 100}%` }} /></div>
      {missions.map((m) => (
        <button key={m.t} className={`mission ${m.done ? "done" : ""}`} onClick={m.go}>
          <span className="ck">{m.done ? <Icon name="check" size={13} /> : null}</span>
          <span style={{ display: "grid", textAlign: "left" }}><b>{m.t}</b><small className="muted">{m.d}</small></span>
        </button>
      ))}
    </details>
  );
  const usage = st.hr?.cap ? `${st.hr.calls}/${st.hr.cap}` : `${st.hr?.calls ?? 0}`;

  return (
    <div className={`office app tab-${tab}`}>
      <header className="obar">
        <Logo />
        <div className="org"><b>{st.tenant.name}</b><small>{tx("{0} · {1} 1 · 팀원 {2}", [uni ? tx("AI 가상 캠퍼스") : tx("AI 회사"), uni ? tx("학과장") : tx("팀장"), team.length])}</small></div>
        <span className="spacer" />
        {!aiReady
          ? <button className="pill warn hbtn" onClick={() => setOpen("ai")} title={tx("AI를 연결하면 진짜 AI가 일해요.")}><Icon name="spark" size={15} />{tx("체험 모드")}</button>
          : <button className="pill hbtn" onClick={() => setOpen("team")} title={tx("인사팀이 관리하는 오늘 AI 사용량")}><Icon name="bolt" size={15} />{tx("오늘 {0}", [usage])}</button>}
        <button className="iconbtn" onClick={() => setOpen("team")} aria-label={tx("우리 팀")}><Icon name="users" /></button>
      </header>

      {tab === "chat" && (
        <div className="chatpage">
          <LeadChat st={st} lead={lead} onCall={() => setCall(true)} onMember={setMember} toast={say}
            onAction={(k) => setOpen(k)} onApprovals={() => goTab("work")} />
          <aside className="teamside" aria-label={tx("우리 팀")}>
            {!aiReady && <button className="cbanner ai" onClick={() => setOpen("ai")}><Icon name="spark" /><span><b>{tx("AI를 연결해 주세요")}</b><small>{tx("지금은 체험 모드예요 · 무료 키로 1분이면 끝나요")}</small></span><Icon name="chevron" size={18} /></button>}
            {st.meeting && <button className="cbanner" onClick={() => setRoom(st.meeting!.id)}><Icon name="users" /><span><b>{tx("회의 중 · {0}", [st.meeting.topic])}</b><small>{tx("눌러서 회의실 들어가기")}</small></span><Icon name="chevron" size={18} /></button>}
            <div className="row"><h3 style={{ margin: 0 }}>{tx("우리 팀")}</h3><span className="spacer" /><button className="btn plain small" onClick={() => setOpen("team")}>{tx("관리")}</button></div>
            <TeamList st={st} onMember={setMember} />
            {missionCard}
          </aside>
        </div>
      )}

      {tab === "office" && (
        <div className="omain">
          <div className="stage s3d">
            {view === "3d" ? <Scene3D {...sceneProps} height="100%" bossLabel={tx("{0} (나)", [boss])} /> : <div style={{ padding: 16 }}><Scene2D {...sceneProps} /></div>}
            <div className="stage-hint">
              {pending > 0 ? <>{tx("결재할 일이")}{" "}<b>{tx("{0}건", [pending])}</b>{" "}{tx("있어요.")}{" "}<button className="link" onClick={() => goTab("work")}>{tx("작업 탭에서 보기")}</button></>
                : st.meeting ? <>{tx("회의 중이에요.")}{" "}<button className="link" onClick={() => setRoom(st.meeting!.id)}>{tx("회의실 들어가기")}</button></>
                : working > 0 ? <>{tx("팀원")}{" "}<b>{tx("{0}명", [working])}</b>{tx("이 일하는 중이에요.")}</>
                : <>{tx("캐릭터를 누르면 그 팀원이 하는 일을 볼 수 있어요.")}</>}
            </div>
            <button className="btn ghost small viewtoggle" onClick={() => { const v = view === "3d" ? "2d" : "3d"; setView(v); try { localStorage.setItem("orchestra.view", v); } catch { /* 무시 */ } }}><Icon name={view === "3d" ? "map" : "cube"} size={16} />{view === "3d" ? tx("평면도") : "3D"}</button>
          </div>
          <div className="roster" aria-label={tx("팀원")}>
            {[lead, ...team].map((b) => {
              const a = ACTIVITY_LABEL[b.activity] ?? ACTIVITY_LABEL.idle;
              return (
                <button key={b.id} className={`rchip ${member === b.id ? "on" : ""}`} onClick={() => setMember(b.id)}>
                  <span className="rface"><Avatar n={b.avatar} /><i className={`dot ${b.activity}`} /></span>
                  <b>{b.name}</b><small>{b.role === "lead" ? (uni ? tx("학과장") : tx("팀장")) : b.field}</small><small className={`st ${a.cls}`}>{a.t}</small>
                </button>
              );
            })}
          </div>
          <footer className="feed" aria-live="polite">
            {st.feed.length === 0 ? <span>{tx("아직 소식이 없어요.")}</span> : st.feed.slice(0, 6).map((f, i) => <span key={f.id}>{i === 0 ? <b>{f.text}</b> : f.text}</span>)}
          </footer>
        </div>
      )}

      {tab === "calendar" && <CalendarTab st={st} toast={say} onMember={setMember} onRoutines={() => setOpen("routines")} />}
      {tab === "work" && <WorkTab st={st} toast={say} onMember={setMember} onRecipes={() => setOpen("recipes")} />}

      {toast && <div className="toast" role="status">{toast}</div>}

      <nav className="tabbar" aria-label={tx("메뉴")}>
        <button className={tab === "chat" && !open ? "on" : ""} onClick={() => goTab("chat")}><span><Icon name="chat" size={22} /></span>{tx("대화")}</button>
        <button className={tab === "office" && !open ? "on" : ""} onClick={() => goTab("office")}><span><Icon name="office" size={22} />{working > 0 && <i className="badge-n soft">{working}</i>}</span>{uni ? tx("캠퍼스") : tx("오피스")}</button>
        <button className={tab === "calendar" && !open ? "on" : ""} aria-label={tx("캘린더")} onClick={() => goTab("calendar")}><span><Icon name="calendar" size={22} />{dueSoon > 0 && <i className="badge-n soft">{dueSoon}</i>}</span>{tx("캘린더")}</button>
        <button className={tab === "work" && !open ? "on" : ""} aria-label={tx("작업")} onClick={() => goTab("work")}><span><Icon name="board" size={22} />{pending + ready > 0 && <i className="badge-n">{pending + ready}</i>}</span>{tx("작업")}</button>
        <button className={open === "more" ? "on" : ""} aria-label={tx("더 보기")} onClick={() => setOpen("more")}><span><Icon name="menu" size={22} /></span>{tx("더 보기")}</button>
      </nav>

      {open === "more" && (
        <div className="scrim" onClick={() => setOpen(null)}>
          <div className="sheet" role="dialog" aria-label={tx("더 보기")} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grid">
              <button onClick={() => setOpen("team")}><span><Icon name="users" /></span>{tx("우리 팀")}</button>
              <button onClick={() => (st.meeting ? (setOpen(null), setRoom(st.meeting.id)) : setOpen("meeting"))}><span><Icon name="chat" /></span>{st.meeting ? tx("회의실") : tx("팀 회의")}</button>
              <button onClick={() => setOpen("recipes")}><span><Icon name="layers" /></span>{tx("레시피")}</button>
              <button onClick={() => setOpen("routines")}><span><Icon name="clock" /></span>{tx("반복 업무")}</button>
              <button onClick={() => setOpen("memory")}><span><Icon name="memory" /></span>{tx("회사 기억")}</button>
              <button onClick={() => setOpen("files")}><span><Icon name="file" /></span>{tx("참고 파일")}</button>
              <button onClick={() => setOpen("ai")}><span><Icon name="spark" /></span>{tx("AI 연결")}</button>
              <button onClick={() => setOpen("connect")}><span><Icon name="link" /></span>{tx("외부 앱 연동")}</button>
              <button onClick={() => setOpen("safety")}><span><Icon name="shield" /></span>{tx("비용·안전")}</button>
              <button onClick={() => setOpen("me")}><span><Icon name="user" /></span>{tx("내 정보")}</button>
              <button onClick={() => setOpen("lang")}><span><Icon name="globe" /></span>{tx("언어")}</button>
              <button onClick={() => { setOpen(null); setTip(true); }}><span><Icon name="help" /></span>{tx("사용법")}</button>
            </div>
            {missionCard}
            <div className="sheet-list">
              <button className="btn plain" onClick={() => go("/start?redo=1")}><Icon name="layers" size={18} />{tx("팀 새로 만들기")}</button>
              <button className="btn plain" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); go("/"); }}><Icon name="logout" size={18} />{tx("로그아웃")}</button>
            </div>
          </div>
        </div>
      )}

      {call && <CallScreen bot={lead} boss={boss} onClose={() => setCall(false)} />}
      {open === "team" && <TeamDrawer st={st} onClose={() => setOpen(null)} onMember={(id) => { setOpen(null); setMember(id); }} onHire={() => setOpen("hire")} onSafety={() => setOpen("safety")} toast={say} />}
      {member && <MemberSheet key={member} id={member} st={st} onClose={() => setMember(null)} toast={say} onChat={() => { setMember(null); goTab("chat"); }} />}
      {open === "recipes" && <RecipesModal st={st} onClose={() => setOpen(null)} onDone={(m) => { say(m); goTab("chat"); }} />}
      {open === "meeting" && <MeetingModal st={st} onClose={() => setOpen(null)} onStarted={(id) => { setOpen(null); setRoom(id); say(tx("팀원들이 회의실로 모이고 있어요")); }} />}
      {open === "routines" && <RoutinesModal st={st} onClose={() => setOpen(null)} toast={say} />}
      {open === "lang" && <LangDrawer onClose={() => setOpen(null)} toast={say} aiCount={st.stats.ai} mock={!!st.mock} />}
      {(open === "me" || open === "safety") && <SettingsModal start={open} onClose={() => setOpen(null)} toast={say} />}
      {open === "memory" && <MemoryDrawer onClose={() => setOpen(null)} toast={say} />}
      {open === "files" && <Drawer title={tx("참고 파일")} onClose={() => setOpen(null)}>
        <FileList toast={say} hint={tx("올린 파일은 팀이 일할 때마다 모두 참고해요. 팀장과 대화할 때 클립 버튼으로 이번 일에 특히 볼 파일을 고를 수 있어요.")} />
      </Drawer>}
      {open === "connect" && <ConnectDrawer onClose={() => setOpen(null)} toast={say} />}
      {open === "ai" && <AIConnect onClose={() => setOpen(null)} toast={say} onChanged={() => refresh()} />}
      {open === "hire" && <HireModal uni={uni} onClose={() => setOpen(null)} onDone={(m) => { say(m); setOpen("team"); }} />}
      {room && <MeetingRoom id={room} onClose={() => setRoom(null)} onBoard={() => { setRoom(null); goTab("work"); }} />}

      {tip && (
        <div className="scrim" onClick={closeTip}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{tx("{0}님의 팀이 준비됐어요", [boss])}</h2>
            <div className="orgmini">
              <span className="om boss"><Icon name="user" size={16} />{tx("{0} (나)", [boss])}</span>
              <span className="omline" />
              <span className="om lead"><span className="omf"><Avatar n={lead.avatar} /></span>{lead.name} {uni ? tx("학과장") : tx("팀장")}</span>
              <span className="omline" />
              <span className="om team">{team.map((m) => <span key={m.id} className="omf" title={`${m.name} · ${m.field}`}><Avatar n={m.avatar} /></span>)}<small>{tx("팀원 {0}명", [team.length])}</small></span>
            </div>
            <div className="tips3">
              <div><Icon name="chat" /><span><b>{tx("팀장에게만 말하기")}</b>{tx("할 일을 말하면 팀장이 개발·마케팅 같은 팀원에게 나눠 맡기고, 다른 팀원이 확인한 뒤 알려 줘요. 전화로 말해도 돼요.")}</span></div>
              <div><Icon name="stamp" /><span><b>{tx("결재만 하기")}</b>{tx("배포·외부 발송·결제처럼 되돌릴 수 없는 일만 승인을 기다려요. 대화방에서 바로 눌러요.")}</span></div>
              <div><Icon name="shield" /><span><b>{tx("비용은 인사팀이")}</b>{tx("일이 없는 팀원은 자동으로 퇴근하고, 많이 쓰면 가벼운 AI로 바꿔요.")}</span></div>
            </div>
            <button className="btn yellow big" onClick={closeTip}>{tx("시작하기")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
