"use client";
import { LangDrawer } from "./LangDrawer";
import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { Logo } from "../TopNav";
import { CloseX, Drawer, go, Tip } from "../ui";
import { CallScreen } from "./Call";
import { Icon } from "../Icon";
import { MemoryDrawer } from "./Memory";
import { FileList } from "../Files";
import { AIConnect } from "./AIConnect";
import { ConnectDrawer, MailDrawer } from "./Connect";
import { PluginsDrawer } from "./Plugins";
import { WikiDrawer } from "./Wiki";
import { MeetingModal, MeetingRoom, RecipesModal, RoutinesModal, SettingsModal } from "./Drawers";
import { LeadChat } from "./LeadChat";
import { Scene2DZoom } from "./Scene";
import { Scene3D } from "./Scene3D";
import { DesignPicker } from "./DesignPicker";
import { HireModal, MemberSheet, TeamDrawer, TeamList } from "./Team";
import { KINDS } from "@/lib/org/kinds";
import { ACTIVITY_LABEL, isOpen, localize, type OfficeState } from "./types";
import { Tour, tourSeen, type TourStep } from "./Tour";
import { WorkTab } from "./Work";
import { LibraryTab } from "./Library";
import { RoadmapTab } from "./Roadmap";
import { StepsCard, useSuggestions } from "./Suggest";
import { CalendarTab } from "./Calendar";
import { UsageCard } from "./Usage";

type Open = null | "team" | "meeting" | "hire" | "recipes" | "routines" | "me" | "safety" | "more" | "ai" | "memory" | "lang" | "files" | "connect" | "mail" | "plugins" | "wiki" | "address" | "design";
type Tab = "chat" | "road" | "office" | "calendar" | "work" | "results";

/**
 * 메인 앱 (휴대폰 우선)
 * - 아래 탭: 대화(팀장과의 대화방, 첫 화면) · 오피스(3D 사무실) · 캘린더(기한·반복·일정) · 작업(진행·결재) · 결과물(보관함) · 더 보기
 * - 대표는 팀장 한 명하고만 이야기한다. 팀원은 팀장이 알아서 부른다.
 * - 1.5초마다 '지금 상황'을 받아 와서 화면과 아바타를 움직인다.
 */
export function OfficeApp() {
  const [st, setSt] = useState<OfficeState | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [member, setMember] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [full, setFull] = useState(false); // 오피스를 화면 가득 크게 보기
  const [local, setLocal] = useState(true); // 로그인 없는 설치형인가
  const project = useRef<string | null>(null);
  const [tab, setTab] = useState<Tab>("chat");
  const [call, setCall] = useState<string | null>(null);
  const [tour, setTour] = useState(false); // 처음 안내
  const tourAll = useRef(true); // 처음부터 도는 안내인지, 이 페이지만 다시 보는 것인지
  const [toast, setToast] = useState("");
  const sug = useSuggestions(`${st?.tenant.id ?? ""}:${st?.stats.tasks ?? 0}`);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/office/state", { cache: "no-store" });
      if (r.status === 401) { go("/login"); return; }
      if (!r.ok) return;
      const j = (await r.json()) as OfficeState;
      if (!j.bots.some((b) => b.role === "lead" && b.status === "active")) { go("/start"); return; }
      // 다른 창에서 프로젝트를 바꿨으면 이 창도 그 프로젝트로 다시 연다 (엉뚱한 팀에 말하지 않게)
      if (project.current && project.current !== j.tenant.id) { location.reload(); return; }
      project.current = j.tenant.id;
      setSt(localize(j));
    } catch { /* 잠깐 끊겨도 다음 차례에 다시 */ }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 1500);
    try {
      if (!tourSeen("orchestra.tour21")) setTour(true);
      setView((localStorage.getItem("orchestra.view") as "3d" | "2d") ?? "3d");
      const h = location.hash.slice(1);
      if (h === "office" || h === "work" || h === "calendar" || h === "results" || h === "road") setTab(h);
      // 카카오 로그인에서 돌아왔을 때
      const k = new URLSearchParams(location.search).get("kakao");
      if (k) {
        setOpen("connect");
        setToast(k === "ok" ? tx("카카오톡에 연결했어요. 내 카톡으로 확인 메시지를 보냈어요.") : k === "denied" ? tx("카카오 로그인을 취소했어요.") : tx("카카오 연결에 실패했어요. 키와 Redirect URI를 확인해 주세요."));
        history.replaceState(null, "", location.pathname + location.hash);
      }
    } catch { /* 저장소가 막힌 브라우저 */ }
    fetch("/api/me").then((r) => r.json()).then((m: { local?: boolean }) => setLocal(!!m.local)).catch(() => {});
    return () => clearInterval(t);
  }, [refresh]);
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [full]);

  const say = (m: string) => {
    setToast(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
    refresh();
  };
  const goTab = (t: Tab) => { setOpen(null); setFull(false); setTab(t); try { history.replaceState(null, "", t === "chat" ? location.pathname : `#${t}`); } catch { /* 체험판 */ } };

  if (!st) return <div className="boot"><span className="spinner" />{tx("오피스를 여는 중…")}</div>;

  const kind = st.tenant.kind;
  const info = KINDS[kind], words = info.words, boss = words.boss;
  const lead = st.bots.find((b) => b.role === "lead" && b.status === "active")!;
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const pending = st.approvals.length;
  const ready = st.tasks.filter((t) => t.status === "queued" && !t.dispatched).length;
  // 오늘·내일이 기한인데 아직 안 끝난 일 (같이 맡긴 단계는 하나로)
  const dueSoon = new Set(st.tasks.filter((t) => t.due_at && isOpen(t) && new Date(t.due_at).getTime() < Date.now() + 2 * 86400000).map((t) => t.group_id ?? t.id)).size;
  const working = team.filter((b) => b.activity === "working").length;
  const aiReady = !st.mock || (st.stats.ai ?? 0) > 0;

  const design = st.tenant.office_design ?? "basic";
  const sceneProps = {
    kind, bots: st.bots, members: [], sessions: st.sessions, selected: member,
    onSelect: (id: string) => setMember(id), onBoss: () => goTab("work"), pendingApprovals: pending, design,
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
        <div key={m.t} className="missionrow">
          <button className={`mission ${m.done ? "done" : ""}`} onClick={m.go}>
            <span className="ck">{m.done ? <Icon name="check" size={13} /> : null}</span><b>{m.t}</b>
          </button>
          <Tip>{m.d}</Tip>
        </div>
      ))}
    </details>
  );
  // 처음 안내: 페이지마다 무엇을 하는 곳인지 짚어 가며 설명한다
  const at = (t: Tab) => () => { if (tab !== t || open) goTab(t); };
  const P = { chat: tx("대화"), office: words.office, calendar: tx("캘린더"), work: tx("작업"), results: tx("결과물"), road: tx("로드맵"), more: tx("더 보기") };
  const steps: TourStep[] = [
    { page: P.chat, title: tx("반가워요! 저는 {0}예요", [lead.name]), text: tx("‘{0}’의 {1} 역할이고, 팀원 {2}명과 함께 일해요. 1분만 화면을 같이 둘러볼까요?", [st.tenant.name, words.lead, team.length]), go: at("chat") },
    { page: P.chat, at: ".lcomposer form", title: tx("할 일은 여기에 적어요"), text: tx("저에게만 말하면 돼요. 제가 알맞은 팀원에게 나눠 맡기고, 다른 팀원이 확인한 뒤 결과를 보여 드려요. 클립 버튼으로 참고 파일도 줄 수 있어요."), go: at("chat") },
    { page: P.chat, at: ".askex", title: tx("무엇을 쓸지 모르겠다면 예시부터"), text: tx("예시를 누르면 자세한 부탁 글이 채워져요. 괄호 부분만 내 상황에 맞게 고쳐서 보내세요."), go: at("chat") },
    { page: P.chat, at: ".sgcard", title: tx("잘 몰라도 괜찮아요"), text: tx("제가 이 분야를 먼저 살펴보고 할 일을 순서대로 정리해 드려요. 하나를 누르고 [이대로 맡기기]만 하면 돼요."), go: at("chat") },
    { page: P.road, at: ".rdtrack", title: tx("처음부터 끝까지의 순서"), text: tx("지금 어느 단계인지, 이번 주에 무엇을 하면 되는지 보여요. 빠뜨리기 쉬운 신고나 준비물, 목표 숫자도 여기에서 챙겨요."), go: at("road") },
    { page: P.chat, at: ".teamside", title: tx("우리 팀을 한눈에"), text: tx("팀원이 쉬는지 일하는지 보여요. 이름을 누르면 하는 일과 맡은 AI를 바꿀 수 있어요."), go: at("chat") },
    { page: P.office, at: ".stage", title: tx("팀이 일하는 모습을 보는 곳"), text: tx("일을 맡기면 팀원이 자리에 앉아 일하고, 회의도 하고, 결재를 받으러 오기도 해요. 사람을 누르면 무엇을 하는지 볼 수 있어요."), go: at("office") },
    { page: P.office, at: ".zoom", title: tx("가까이 보고 싶을 때"), text: tx("＋와 －, 마우스 휠, 두 손가락으로 확대하고 끌어서 옮겨요. 맨 위 버튼을 누르면 화면 가득 커져요."), go: at("office") },
    { page: P.calendar, at: ".cal", title: tx("기한과 일정이 모이는 곳"), text: tx("“금요일까지 해 줘”라고 말하면 그 날짜에 저절로 들어와요. 날짜를 누르면 그날 할 일이 보여요."), go: at("calendar") },
    { page: P.calendar, at: ".calpage .whead .btn.ghost", title: tx("매번 시키지 않아도 돼요"), text: tx("매주 월요일 보고서처럼 되풀이되는 일은 반복 업무로 한 번만 정해 두세요. 때가 되면 팀이 알아서 해요."), go: at("calendar") },
    { page: P.work, at: ".worktab .whead", title: tx("지금 무엇을 하는지"), text: tx("진행 중인 일, 승인을 기다리는 일, 끝난 일이 순서대로 보여요. 이름을 누르면 기한을 바꾸거나 멈출 수 있어요."), go: at("work") },
    { page: P.work, at: ".tabbar .twork", title: tx("중요한 일은 꼭 물어봐요"), text: tx("바깥으로 보내기, 결제, 배포처럼 되돌릴 수 없는 일은 승인하기 전에는 하지 않아요. 기다리는 일이 있으면 여기에 숫자가 떠요."), go: at("work") },
    { page: P.results, at: ".libtab .libkinds", title: tx("만든 것은 모두 여기에"), text: tx("보고서, 표, 글, 코드가 종류별로 모여요. 제목이나 내용으로 찾고, 별표를 달고, 워드나 엑셀로 내려받을 수 있어요."), go: at("results") },
    { page: P.more, at: ".sheet-grid", title: tx("나머지 기능은 여기"), text: tx("팀 회의, 레시피, 팀의 기억, AI 연결, 언어, 비용 한도가 모여 있어요. 이 안내도 [사용법]에서 다시 볼 수 있어요."), go: () => setOpen("more") },
    { page: P.chat, at: aiReady ? ".lcomposer form" : ".cbanner.ai", title: aiReady ? tx("이제 첫 일을 맡겨 보세요") : tx("마지막으로, AI를 연결해 주세요"),
      text: aiReady ? tx("예시를 하나 골라 고쳐 보내면 바로 시작할게요.") : tx("지금은 연습용 답이 나와요. 무료 AI 키를 연결하면 진짜로 일을 시작해요. 연습으로 먼저 말을 걸어 봐도 괜찮아요."), go: at("chat") },
  ];
  const usage = st.hr?.cap ? `${st.hr.calls}/${st.hr.cap}` : `${st.hr?.calls ?? 0}`;

  return (
    <div className={`office app tab-${tab}`}>
      <header className="obar">
        <Logo />
        <button className="iconbtn" onClick={() => go("/")} aria-label={tx("프로젝트 목록")} title={tx("프로젝트 목록")}><Icon name="back" /></button>
        <div className="org"><b>{st.tenant.name}</b><small>{tx("{0} · {1} 1 · 팀원 {2}", [info.label, words.lead, team.length])}</small></div>
        <span className="spacer" />
        {!aiReady
          ? <button className="pill warn hbtn" onClick={() => setOpen("ai")} title={tx("AI를 연결하면 진짜 AI가 일해요.")}><Icon name="spark" size={15} />{tx("체험 모드")}</button>
          : <button className="pill hbtn" onClick={() => setOpen("team")} title={tx("인사팀이 관리하는 오늘 AI 사용량")}><Icon name="bolt" size={15} />{tx("오늘 {0}", [usage])}</button>}
        <button className="iconbtn" onClick={() => setOpen("team")} aria-label={tx("우리 팀")}><Icon name="users" /></button>
        <button className="iconbtn" onClick={() => { tourAll.current = false; setTour(true); }} aria-label={tx("이 페이지 설명 보기")} title={tx("이 페이지 설명 보기")}><Icon name="help" /></button>
      </header>

      {tab === "chat" && (
        <div className="chatpage">
          <LeadChat st={st} lead={lead} onCall={() => setCall(lead.id)} onMember={setMember} toast={say} sug={sug}
            onRoad={() => goTab("road")} onAction={(k) => setOpen(k)} onApprovals={() => goTab("work")} />
          <aside className="teamside" aria-label={tx("우리 팀")}>
            {!aiReady && <button className="cbanner ai" onClick={() => setOpen("ai")}><Icon name="spark" /><span><b>{tx("AI를 연결해 주세요")}</b><small>{tx("무료 · 1분")}</small></span><Icon name="chevron" size={18} /></button>}
            {st.meeting && <button className="cbanner" onClick={() => setRoom(st.meeting!.id)}><Icon name="users" /><span><b>{tx("회의 중 · {0}", [st.meeting.topic])}</b><small>{tx("눌러서 회의실 들어가기")}</small></span><Icon name="chevron" size={18} /></button>}
            {sug.data && <StepsCard compact data={sug.data} reload={sug.load} toast={say} onRoad={() => goTab("road")} />}
            <div className="row"><h3 style={{ margin: 0 }}>{tx("우리 팀")}</h3><span className="spacer" /><button className="btn plain small" onClick={() => setOpen("team")}>{tx("관리")}</button></div>
            <TeamList st={st} onMember={setMember} />
            {missionCard}
          </aside>
        </div>
      )}

      {tab === "office" && (
        <div className="omain">
          <div className={`stage s3d ${full ? "full" : ""}`}>
            {view === "3d" ? <Scene3D {...sceneProps} height="100%" bossLabel={tx("{0} (나)", [boss])} full={full} onFull={() => setFull(!full)} /> : <Scene2DZoom {...sceneProps} full={full} onFull={() => setFull(!full)} />}
            {full && <CloseX onClose={() => setFull(false)} />}
            <div className="stage-hint">
              {pending > 0 ? <>{tx("결재할 일이")}{" "}<b>{tx("{0}건", [pending])}</b>{" "}{tx("있어요.")}{" "}<button className="link" onClick={() => goTab("work")}>{tx("작업 탭에서 보기")}</button></>
                : st.meeting ? <>{tx("회의 중이에요.")}{" "}<button className="link" onClick={() => setRoom(st.meeting!.id)}>{tx("회의실 들어가기")}</button></>
                : working > 0 ? <>{tx("팀원 {0}명이 일하는 중이에요.", [working])}</>
                : <>{tx("캐릭터를 누르면 그 팀원이 하는 일을 볼 수 있어요.")}</>}
            </div>
            <div className="stagebtns"><button className="btn ghost small" onClick={() => setOpen("design")}><Icon name="pencil" size={16} />{tx("디자인")}</button>
            <button className="btn ghost small" onClick={() => { const v = view === "3d" ? "2d" : "3d"; setView(v); try { localStorage.setItem("orchestra.view", v); } catch { /* 무시 */ } }}><Icon name={view === "3d" ? "map" : "cube"} size={16} />{view === "3d" ? tx("평면도") : "3D"}</button></div>
          </div>
          <div className="roster" aria-label={tx("팀원")}>
            {[lead, ...team].map((b) => {
              const a = ACTIVITY_LABEL[b.activity] ?? ACTIVITY_LABEL.idle;
              return (
                <button key={b.id} className={`rchip ${member === b.id ? "on" : ""}`} onClick={() => setMember(b.id)}>
                  <span className="rface"><Avatar n={b.avatar} /><i className={`dot ${b.activity}`} /></span>
                  <b>{b.name}</b><small>{b.role === "lead" ? (words.lead) : b.field}</small><small className={`st ${a.cls}`}>{a.t}</small>
                </button>
              );
            })}
          </div>
          <footer className="feed" aria-live="polite">
            {st.feed.length === 0 ? <span>{tx("아직 소식이 없어요.")}</span> : st.feed.slice(0, 6).map((f, i) => <span key={f.id}>{i === 0 ? <b>{f.text}</b> : f.text}</span>)}
          </footer>
        </div>
      )}

      {tab === "road" && <RoadmapTab sug={sug} toast={say} onStarted={() => goTab("chat")} />}
      {tab === "calendar" && <CalendarTab st={st} toast={say} onMember={setMember} onRoutines={() => setOpen("routines")} />}
      {tab === "work" && <WorkTab st={st} toast={say} onMember={setMember} onRecipes={() => setOpen("recipes")} />}
      {tab === "results" && <LibraryTab onWiki={() => setOpen("wiki")} toast={say} />}

      {!tour && !open && !call && !room && !member && !full && <UsageCard done={st.tasks.filter((t) => t.status === "done").length} toast={say} />}
      {toast && <div className="toast" role="status">{toast}</div>}

      <nav className="tabbar" aria-label={tx("메뉴")}>
        <button className={tab === "chat" && !open ? "on" : ""} onClick={() => goTab("chat")}><span><Icon name="chat" size={22} /></span>{tx("대화")}</button>
        <button className={tab === "road" && !open ? "on" : ""} aria-label={tx("로드맵")} onClick={() => goTab("road")}><span><Icon name="map" size={22} />{(sug.data?.due.filter((c) => c.must).length ?? 0) > 0 && <i className="badge-n soft">{sug.data!.due.filter((c) => c.must).length}</i>}</span>{tx("로드맵")}</button>
        <button className={tab === "office" && !open ? "on" : ""} onClick={() => goTab("office")}><span><Icon name="office" size={22} />{working > 0 && <i className="badge-n soft">{working}</i>}</span>{words.office}</button>
        <button className={`tcal ${tab === "calendar" && !open ? "on" : ""}`} aria-label={tx("캘린더")} onClick={() => goTab("calendar")}><span><Icon name="calendar" size={22} />{dueSoon > 0 && <i className="badge-n soft">{dueSoon}</i>}</span>{tx("캘린더")}</button>
        <button className={`twork ${tab === "work" && !open ? "on" : ""}`} aria-label={tx("작업")} onClick={() => goTab("work")}><span><Icon name="board" size={22} />{pending + ready > 0 && <i className="badge-n">{pending + ready}</i>}</span>{tx("작업")}</button>
        <button className={tab === "results" && !open ? "on" : ""} aria-label={tx("결과물")} onClick={() => goTab("results")}><span><Icon name="box" size={22} /></span>{tx("결과물")}</button>
        <button className={open === "more" ? "on" : ""} aria-label={tx("더 보기")} onClick={() => setOpen("more")}><span><Icon name="menu" size={22} /></span>{tx("더 보기")}</button>
      </nav>

      {open === "design" && <DesignPicker now={design} onClose={() => setOpen(null)} toast={say} onPicked={refresh} />}
      {open === "more" && (
        <div className="scrim" onClick={() => setOpen(null)}>
          <div className="sheet" role="dialog" aria-label={tx("더 보기")} onClick={(e) => e.stopPropagation()}>
            <div className="row"><b>{tx("더 보기")}</b><span className="spacer" /><CloseX onClose={() => setOpen(null)} /></div>
            <div className="sheet-grid">
              <button onClick={() => setOpen("team")}><span><Icon name="users" /></span>{tx("우리 팀")}</button>
              <button onClick={() => (st.meeting ? (setOpen(null), setRoom(st.meeting.id)) : setOpen("meeting"))}><span><Icon name="chat" /></span>{st.meeting ? tx("회의실") : tx("팀 회의")}</button>
              <button className="mcal" onClick={() => { setOpen(null); goTab("calendar"); }}><span><Icon name="calendar" /></span>{tx("캘린더")}</button>
              <button onClick={() => setOpen("recipes")}><span><Icon name="layers" /></span>{tx("레시피")}</button>
              <button onClick={() => setOpen("routines")}><span><Icon name="clock" /></span>{tx("반복 업무")}</button>
              <button onClick={() => setOpen("memory")}><span><Icon name="memory" /></span>{tx("팀의 기억")}</button>
              <button onClick={() => setOpen("files")}><span><Icon name="file" /></span>{tx("참고 파일")}</button>
              <button onClick={() => setOpen("ai")}><span><Icon name="spark" /></span>{tx("AI 연결")}</button>
              <button onClick={() => setOpen("wiki")}><span><Icon name="book" /></span>{tx("LLM 위키")}</button>
              <button onClick={() => setOpen("plugins")}><span><Icon name="plug" /></span>{tx("플러그인")}</button>
              <button onClick={() => setOpen("mail")}><span><Icon name="mail" /></span>{tx("내 이메일")}</button>
              <button onClick={() => setOpen("connect")}><span><Icon name="link" /></span>{tx("외부 앱 연동")}</button>
              <button onClick={() => setOpen("safety")}><span><Icon name="shield" /></span>{tx("비용·안전")}</button>
              <button onClick={() => setOpen("me")}><span><Icon name="user" /></span>{tx("내 정보")}</button>
              <button onClick={() => setOpen("lang")}><span><Icon name="globe" /></span>{tx("언어")}</button>
              <button onClick={() => { setOpen(null); tourAll.current = true; setTour(true); }}><span><Icon name="help" /></span>{tx("사용법")}</button>
            </div>
            {missionCard}
            <div className="sheet-list">
              <button className="btn plain" onClick={() => go("/")}><Icon name="board" size={18} />{tx("프로젝트 목록")}</button>
              <button className="btn plain" onClick={() => go("/start?redo=1")}><Icon name="layers" size={18} />{tx("팀 새로 만들기")}</button>
              {!local && <button className="btn plain" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); go("/"); }}><Icon name="logout" size={18} />{tx("로그아웃")}</button>}
            </div>
          </div>
        </div>
      )}

      {call && <CallScreen key={call} bot={st.bots.find((b) => b.id === call) ?? lead} boss={boss} onClose={() => setCall(null)} />}
      {open === "team" && <TeamDrawer st={st} onClose={() => setOpen(null)} onMember={(id) => { setOpen(null); setMember(id); }} onHire={() => setOpen("hire")} onSafety={() => setOpen("safety")} toast={say} />}
      {member && <MemberSheet key={member} id={member} st={st} onClose={() => setMember(null)} toast={say} onChat={() => { setMember(null); goTab("chat"); }} onCall={() => { setCall(member); setMember(null); }} />}
      {open === "recipes" && <RecipesModal st={st} onClose={() => setOpen(null)} onDone={(m) => { say(m); goTab("chat"); }} />}
      {open === "meeting" && <MeetingModal st={st} onClose={() => setOpen(null)} onStarted={(id) => { setOpen(null); setRoom(id); say(tx("팀원들이 회의실로 모이고 있어요")); }} />}
      {open === "routines" && <RoutinesModal st={st} onClose={() => setOpen(null)} toast={say} />}
      {open === "lang" && <LangDrawer onClose={() => setOpen(null)} toast={say} aiCount={st.stats.ai} mock={!!st.mock} />}
      {(open === "me" || open === "safety") && <SettingsModal start={open} onClose={() => setOpen(null)} toast={say} />}
      {open === "memory" && <MemoryDrawer onClose={() => setOpen(null)} toast={say} />}
      {open === "files" && <Drawer title={tx("참고 파일")} onClose={() => setOpen(null)} tip={tx("올린 파일은 팀이 일할 때마다 모두 참고해요. 팀장과 대화할 때 클립 버튼으로 이번 일에 특히 볼 파일을 고를 수 있어요.")}>
        <FileList toast={say} />
      </Drawer>}
      {open === "wiki" && <WikiDrawer onClose={() => setOpen(null)} toast={say} onAddress={() => setOpen("address")} />}
      {(open === "plugins" || open === "address") && <PluginsDrawer key={open} start={open === "address" ? "custom" : undefined} onWiki={() => setOpen("wiki")} onClose={() => setOpen(null)} toast={say} />}
      {open === "mail" && <MailDrawer onClose={() => setOpen(null)} toast={say} />}
      {open === "connect" && <ConnectDrawer onClose={() => setOpen(null)} toast={say} />}
      {open === "ai" && <AIConnect onClose={() => setOpen(null)} toast={say} onChanged={() => refresh()} />}
      {open === "hire" && <HireModal kind={kind} onClose={() => setOpen(null)} onDone={(m) => { say(m); setOpen("team"); }} />}
      {room && <MeetingRoom id={room} onClose={() => setRoom(null)} onBoard={() => { setRoom(null); goTab("work"); }} />}

      {tour && <Tour steps={tourAll.current ? steps : steps.filter((x) => x.page === P[tab])} avatar={lead.avatar} name={lead.name} storeKey="orchestra.tour21"
        onClose={() => { setTour(false); goTab(tourAll.current ? "chat" : tab); }} />}
    </div>
  );
}
