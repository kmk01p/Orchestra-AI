"use client";
import { trDeep, tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { useEffect, useRef, useState } from "react";
import { Avatar, SchoolIcon, ShopIcon } from "../Avatar";
import { Logo } from "../TopNav";
import { api, go, hasQuery } from "../ui";
import { AIConnectPanel } from "../office/AIConnect";
import { FileList } from "../Files";
import { Icon } from "../Icon";
import { trOrg } from "@/lib/org/translate";
import { DEFAULT_RULES, type Rules } from "@/lib/org/rules";
import { EditList, RulesEditor } from "../RulesEditor";
import { TierBadge, TierMap, TierPicker } from "../Tier";
import { REVIEWER_RE, type Kind, type Member, type Org } from "@/lib/org/types";

/**
 * 온보딩 마법사
 *  ① AI 연결 (무료 키)  ② 회사/학교 정하기 → 아틀라스와 버튼으로 대화(3~5번, 건너뛰기 가능)
 *  ③ 팀 꾸미기: 팀장 1명 + 분야별 팀원(개발·마케팅·디자인·검수…)  ④ 조직도 확정 → 바로 팀장과 대화
 */

const AVATARS = [0, 2, 4, 6, 7, 8, 9, 10, 1, 3, 5]; // 서버(apply.ts)와 같은 순서
// 같은 분야를 여러 명 둘 수 있는 분야와, 두 번째·세 번째 사람의 기본 '하는 일' (분야 이름은 화면 언어로 바뀌므로 tx로 맞춰 본다)
const MORE_ROLE: Record<string, string[]> = {
  "개발": ["서버와 데이터 기능을 만들어요", "테스트와 자동화를 맡아요"],
  "실습": ["실습 채점 기준과 예시 답안을 만들어요"],
  "디자인": ["아이콘과 그림을 만들어요"],
  "마케팅": ["SNS와 광고 문구를 써요"],
};
const moreRoles = (field: string) => Object.entries(MORE_ROLE).find(([k]) => tx(k) === field)?.[1].map((r) => tx(r));
const FIELD_PRESETS: Record<Kind, Member[]> = trDeep({
  company: [
    { name: "", field: "개발", role: "웹·앱 화면과 기능을 만들어요", model_tier: "coding" },
    { name: "", field: "디자인", role: "화면과 이미지 시안을 만들어요", model_tier: "light" },
    { name: "", field: "마케팅", role: "홍보 문구와 고객 메일을 써요", model_tier: "light" },
    { name: "", field: "리서치", role: "시장과 경쟁사를 조사해요", model_tier: "reasoning" },
    { name: "", field: "검수", role: "결과물을 꼼꼼히 확인해요", model_tier: "coding" },
    { name: "", field: "고객지원", role: "고객 문의에 답장을 써요", model_tier: "light" },
    { name: "", field: "데이터", role: "숫자를 모아 분석해요", model_tier: "reasoning" },
  ],
  university: [
    { name: "", field: "강의", role: "강의안과 수업 자료를 만들어요", model_tier: "reasoning" },
    { name: "", field: "실습", role: "실습 문제와 풀이를 만들어요", model_tier: "coding" },
    { name: "", field: "상담", role: "학생 질문과 진로 상담을 도와요", model_tier: "light" },
    { name: "", field: "행정", role: "입학·수료 안내를 맡아요", model_tier: "light" },
    { name: "", field: "채점", role: "과제를 채점하고 결과를 확인해요", model_tier: "coding" },
    { name: "", field: "연구", role: "자료를 찾아 요약해요", model_tier: "reasoning" },
  ],
});
const NAME_POOL = trDeep(["누리", "다온", "라온", "마루", "보라", "새봄", "아라", "하람", "가람", "솔", "별", "단비"]);
const GOALS = trDeep({
  company: ["온라인 쇼핑몰 운영", "예약 앱 만들기", "유튜브 채널 키우기", "카페 마케팅", "1인 개발 스타트업"],
  university: ["코딩 부트캠프", "영어 회화 학교", "AI 공부 모임", "수능 수학 과외", "디자인 아카데미"],
});
type Chat = { who: "atlas" | "me"; text: string };
/** 추천 팀(서버의 한국어 기본값)을 지금 언어로 바꿔서 받기. 진짜 AI가 만든 팀은 이미 그 언어라 그대로 */
type Saved = { stage: number; kind: Kind; name: string; goal: string; sessionId: string | null; chat: Chat[]; choices: string[]; asked: number; org: Org | null; started?: string; rules?: Rules };
const KEY = "orchestra.wizard";
const blank: Saved = { stage: 0, kind: "company", name: "", goal: "", sessionId: null, chat: [], choices: [], asked: 0, org: null };
/** 인터뷰를 시작할 때 적은 내용. 그대로면 '다음'을 눌러도 처음부터 다시 묻지 않고 이어서 해요 */
const startKey = (s: Pick<Saved, "kind" | "name" | "goal">) => JSON.stringify([s.kind, s.name.trim(), s.goal.trim()]);

export function Wizard() {
  const [s, setS] = useState<Saved>(blank);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mock, setMock] = useState(false);
  const [sure, setSure] = useState(false);
  const [aiCount, setAiCount] = useState(0);
  const [note, setNote] = useState("");
  const set = (p: Partial<Saved>) => setS((o) => ({ ...o, ...p }));

  useEffect(() => {
    (async () => {
      const me = await api<{ user: unknown; workspace: { ready: boolean } | null }>("/api/me").catch(() => ({ user: null, workspace: null }));
      if (!me.user) { go("/signup"); return; }
      if (me.workspace?.ready && !hasQuery("redo")) { go("/office"); return; }
      // 가입 직후 순서: 워크스페이스 → AI 연결 → 조직 만들기
      if (!me.workspace) await api("/api/workspace", "POST").catch(() => {});
      let saved = blank;
      try { const raw = sessionStorage.getItem(KEY); if (raw && !hasQuery("redo")) saved = { ...blank, ...JSON.parse(raw) }; } catch {}
      const ai = await api<{ connections: { enabled: boolean }[]; server_key: boolean }>("/api/ai").catch(() => ({ connections: [], server_key: false }));
      const n = ai.connections.filter((c) => c.enabled).length;
      setAiCount(n);
      let skipped = false;
      try { skipped = sessionStorage.getItem("orchestra.aiSkip") === "1"; } catch {}
      if (saved.stage <= 0 && !n && !ai.server_key && !skipped) saved = { ...saved, stage: -1 };
      // 다시 만드는 경우: 이미 고쳐 둔 규칙을 처음 값으로 되돌리지 않는다
      if (me.workspace?.ready && !saved.rules) {
        const cur = await api<Rules>("/api/settings").catch(() => null);
        if (cur) saved = { ...saved, rules: Object.fromEntries(Object.entries(DEFAULT_RULES).map(([k, v]) => [k, (cur as Record<string, unknown>)[k] === undefined ? v : (cur as Record<string, unknown>)[k]])) as Rules };
      }
      setS(saved);
      setLoaded(true);
    })();
  }, []);
  useEffect(() => { if (loaded) try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch {} }, [s, loaded]);

  async function run<T>(fn: () => Promise<T>) {
    setErr(""); setBusy(true);
    try { return await fn(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }

  const resumable = !!s.sessionId && s.chat.length > 0 && s.started === startKey(s);
  const startInterview = () => {
    // 같은 내용으로 이미 질문을 받고 있었다면, 새로 시작하지 않고 하던 곳으로 돌아가요 (답과 추천 팀이 사라지지 않게)
    if (resumable) { set({ stage: 1 }); return; }
    return newInterview();
  };
  const newInterview = () => run(async () => {
    const r = await api<{ sessionId: string; question: string; choices: string[]; asked: number; mock: boolean }>("/api/onboarding", "POST",
      { kind: s.kind, name: s.name.trim(), goal: s.goal.trim() });
    setMock(r.mock);
    set({ stage: 1, sessionId: r.sessionId, chat: [{ who: "me", text: s.goal.trim() }, { who: "atlas", text: tx(r.question) }], choices: r.choices.map((c) => tx(c)), asked: r.asked, org: null, started: startKey(s) });
  });

  const answer = (text: string) => run(async () => {
    const chat: Chat[] = [...s.chat, { who: "me", text }];
    set({ chat, choices: [] });
    const r = await api<{ question: string | null; choices: string[]; asked?: number; org: Org | null; mock: boolean }>("/api/onboarding/answer", "POST", { sessionId: s.sessionId, text });
    setMock(r.mock);
    if (r.org) set({ chat: [...chat, { who: "atlas", text: tx("좋아요. 이 일에 맞는 팀을 짜 봤어요. 자유롭게 고쳐 보세요.") }], org: trOrg({ ...r.org, org_name: s.name.trim() || r.org.org_name }), asked: Math.max(s.asked, 5) });
    else set({ chat: [...chat, { who: "atlas", text: tx(r.question!) }], choices: r.choices.map((c) => tx(c)), asked: r.asked ?? s.asked + 1 });
  });

  const usePreset = () => run(async () => {
    const r = await api<{ org: Org }>("/api/onboarding/preset", "POST", { sessionId: s.sessionId });
    set({ org: trOrg({ ...r.org, org_name: s.name.trim() || r.org.org_name }), stage: 2 });
  });

  const approve = () => run(async () => {
    await api("/api/onboarding/approve", "POST", { sessionId: s.sessionId, org: s.org, rules: s.rules ?? DEFAULT_RULES });
    try { sessionStorage.removeItem(KEY); localStorage.removeItem("orchestra.tip10"); } catch {}
    go("/office");
  });

  if (!loaded) return <div className="wrap muted">{tx("불러오는 중…")}</div>;
  const words = s.kind === "university" ? { boss: tx("총장"), org: tx("학교"), lead: tx("학과장"), member: tx("교수진") } : { boss: tx("대표"), org: tx("회사"), lead: tx("팀장"), member: tx("팀원") };
  const stepIdx = s.stage < 0 ? 0 : s.stage <= 1 ? 1 : s.stage;

  return (
    <>
      <header className="topnav">
        <Logo /><span className="spacer" />
        {mock && <span className="pill warn" title={tx("AI가 연결되지 않아 미리 준비된 답으로 움직여요")}>{tx("체험 모드")}</span>}
        {s.stage > 0 && <button className="btn plain" onClick={() => { if (sure) { setS({ ...blank, rules: s.rules }); setSure(false); } else { setSure(true); setTimeout(() => setSure(false), 3000); } }}>{sure ? tx("정말 처음부터? 한 번 더") : tx("처음부터")}</button>}
      </header>
      <main className="wrap wizard" style={{ maxWidth: 1080 }}>
        <div className="stepper" aria-label={tx("진행 단계")}>
          {[tx("AI 연결"), tx("무엇을 할지"), tx("팀 꾸미기"), tx("확정")].map((t, i) => {
            // 끝낸 단계는 눌러서 되돌아갈 수 있어요 (적어 둔 내용은 그대로)
            const back = i < stepIdx && !busy && (i !== 2 || !!s.org);
            const cls = i < stepIdx ? "done" : i === stepIdx ? "on" : "";
            return back
              ? <button type="button" key={t} className={`${cls} back`} title={tx("이 단계로 돌아가기")} onClick={() => set({ stage: i === 1 ? (s.sessionId && s.chat.length ? 1 : 0) : [-1, 0, 2, 3][i] })}><i>{i + 1}</i>{t}</button>
              : <div key={t} className={cls} aria-current={i === stepIdx ? "step" : undefined}><i>{i + 1}</i>{t}</div>;
          })}
        </div>

        {s.stage === -1 && (
          <section className="aistep">
            <div>
              <h1>{tx("먼저, 팀이 쓸 AI를 연결해요")}</h1>
              <p className="sub">{tx("무료 키 하나면 충분해요. 연결한 AI로 아틀라스가 팀을 설계하고, 팀장과 팀원들이 일해요.")}</p>
            </div>
            <AIConnectPanel toast={setNote} onChanged={setAiCount} />
            {note && <div className="notice">{note}</div>}
            <div className="row">
              <button className="btn yellow big" disabled={aiCount === 0} onClick={() => set({ stage: 0 })}>{tx("다음: 조직 정하기")}</button>
              <button className="btn plain" onClick={() => { try { sessionStorage.setItem("orchestra.aiSkip", "1"); } catch {} set({ stage: 0 }); }}>{tx("나중에 연결하기 (체험 모드로 둘러보기)")}</button>
            </div>
          </section>
        )}

        {s.stage === 0 && (
          <section style={{ display: "grid", gap: 22 }}>
            <div>
              <h1>{tx("무엇을 만들까요?")}</h1>
              <p className="sub">{tx("하나를 눌러 주세요.")}</p>
              <div className="pick2">
                <button type="button" className={`pick ${s.kind === "company" ? "on" : ""}`} onClick={() => set({ kind: "company" })}>
                  <ShopIcon /><b>{tx("AI 회사")}</b><span>{tx("팀장 한 명과 개발·마케팅 같은 팀원들")}</span>
                </button>
                <button type="button" className={`pick ${s.kind === "university" ? "on" : ""}`} onClick={() => set({ kind: "university" })}>
                  <SchoolIcon /><b>{tx("AI 가상 학교")}</b><span>{tx("학과장 한 명과 강의·실습·상담 교수진")}</span>
                </button>
              </div>
            </div>
            <label className="field" style={{ fontSize: 18 }}>{tx("{0} 이름", [words.org])}
              <input className="input" maxLength={40} value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder={s.kind === "university" ? tx("예: 별빛 코딩스쿨") : tx("예: 룸레인")} />
            </label>
            <div className="field" style={{ fontSize: 18 }}>{tx("어떤 일을 하고 싶어요?")}
              <div className="chips">
                {GOALS[s.kind].map((g) => <button type="button" key={g} className={`chip ${s.goal === g ? "on" : ""}`} onClick={() => set({ goal: g })}>{g}</button>)}
              </div>
              <input className="input" maxLength={500} value={s.goal} onChange={(e) => set({ goal: e.target.value })} placeholder={tx("버튼을 누르거나 직접 써도 돼요")} />
            </div>
            <div className="field" style={{ fontSize: 18 }}>{tx("참고 파일 (선택)")}
              <FileList toast={setErr} hint={tx("공고문, 회사 소개서처럼 팀이 알아야 할 자료를 올려 두면 아틀라스가 팀을 짤 때도, 팀이 일할 때도 모두 참고해요.")} />
            </div>
            {err && <p className="error">{err}</p>}
            <div className="row">
              <button className="btn yellow big" disabled={busy || !s.name.trim() || s.goal.trim().length < 2} onClick={startInterview}>
                {busy ? tx("아틀라스를 부르는 중…") : resumable ? tx("다음: 이어서 하기") : tx("다음: 팀 추천받기")}
              </button>
              <button type="button" className="btn ghost big" onClick={() => set({ stage: -1 })}>{tx("이전: AI 연결")}</button>
              {s.sessionId && s.chat.length > 0 && !resumable && s.name.trim() && s.goal.trim().length >= 2 && <span className="muted">{tx("내용을 바꿔서 질문을 처음부터 다시 해요")}</span>}
              {(!s.name.trim() || s.goal.trim().length < 2) && <span className="muted">{!s.name.trim() ? tx("{0} 이름을 적어 주세요", [words.org]) : tx("하고 싶은 일을 골라 주세요")}</span>}
            </div>
          </section>
        )}

        {s.stage === 1 && <Interview s={s} busy={busy} err={err} onAnswer={answer} onPreset={usePreset} onBack={() => set({ stage: 0 })} onTeam={() => set({ stage: 2 })} />}

        {s.stage === 2 && s.org && (
          <TeamEditor org={s.org} words={words} onChange={(org) => set({ org })} onBack={() => set({ stage: 1 })} onNext={() => set({ stage: 3 })} />
        )}

        {s.stage === 3 && s.org && (
          <section style={{ display: "grid", gap: 18 }}>
            <div>
              <h1>{tx("이대로 시작할까요?")}</h1>
              <p className="sub">{tx("{0}님은 {1}", [words.boss, words.lead])} <b>{s.org.lead.name}</b>{tx("하고만 이야기하면 돼요. {0} 일을 나눠 {1}에게 맡겨요.", [josa(s.org.lead.name, "이/가"), words.member])}</p>
            </div>
            <OrgChart org={s.org} boss={words.boss} lead={words.lead} />
            <div className="rules-box">
              <div className="card"><b>{tx("팀이 알아서 끝내는 일")}</b><EditList tone="ok" items={s.org.self_approve} onChange={(self_approve) => set({ org: { ...s.org!, self_approve } })} placeholder={tx("예: 자료 조사")} /></div>
              <div className="card"><b>{tx("{0}님 결재가 필요한 일", [words.boss])}</b><EditList tone="warn" items={s.org.escalate_to_human} onChange={(escalate_to_human) => set({ org: { ...s.org!, escalate_to_human } })} placeholder={tx("예: 고객에게 메일 보내기")} /></div>
            </div>
            <RulesEditor rules={s.rules ?? DEFAULT_RULES} onChange={(rules) => set({ rules })} words={words} />
            {err && <p className="error">{err}</p>}
            <div className="row">
              <button className="btn ghost big" onClick={() => set({ stage: 2 })}>{tx("팀 다시 고치기")}</button>
              <button className="btn yellow big" disabled={busy} onClick={approve}>{busy ? tx("준비 중…") : tx("확정하고 {0}에게 말 걸기", [s.org.lead.name])}</button>
            </div>
          </section>
        )}
      </main>
    </>
  );
}

function Interview({ s, busy, err, onAnswer, onPreset, onBack, onTeam }: { s: Saved; busy: boolean; err: string; onAnswer: (t: string) => void; onPreset: () => void; onBack: () => void; onTeam: () => void }) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { (done.current ?? end.current)?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [s.chat.length, busy, !!s.org]);
  return (
    <section style={{ display: "grid", gap: 18 }}>
      <div>
        <h1>{tx("아틀라스의 질문에 답해 주세요")}</h1>
        <p className="sub">{s.org ? tx("질문이 끝났어요. 추천 팀을 확인해 보세요.") : tx("버튼을 누르기만 하면 돼요. 필요한 것만 물어봐요 (많아야 5개).")}</p>
        <div className="progress" aria-label={tx("질문 진행")}><i style={{ width: `${s.org ? 100 : Math.min(100, (s.asked / 5) * 100)}%` }} /></div>
      </div>
      <div className="atlas-chat">
        {s.chat.map((c, i) => c.who === "atlas" ? (
          <div className="say" key={i}><div className="face"><Avatar n={11} system /></div><div className="bubble">{c.text}</div></div>
        ) : (
          <div className="say me" key={i}><div className="bubble">{c.text}</div></div>
        ))}
        {busy && <div className="say"><div className="face"><Avatar n={11} system /></div><div className="bubble muted">{tx("생각하는 중…")}</div></div>}
        <div ref={end} />
      </div>
      {!busy && s.org && (
        <div className="row" ref={done}><button className="btn yellow big" onClick={onTeam}>{tx("다음: 추천 팀 보기")}</button></div>
      )}
      {!busy && !s.org && (
        <div style={{ display: "grid", gap: 12, maxWidth: 760 }}>
          {s.choices.length > 0 && <div className="chips">{s.choices.map((c) => <button key={c} className="chip" style={{ fontSize: 17 }} onClick={() => onAnswer(c)}>{c}</button>)}</div>}
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAnswer(text.trim()); setText(""); } }}>
            <input className="input" style={{ flex: 1 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("직접 쓰고 싶으면 여기에 (선택)")} maxLength={1000} />
            <button className="btn" disabled={!text.trim()}>{tx("보내기")}</button>
          </form>
        </div>
      )}
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button className="btn plain" onClick={onBack}>{tx("← 뒤로")}</button>
        <span className="spacer" />
        {!s.org && <button className="btn ghost" disabled={busy} onClick={onPreset}>{tx("질문 건너뛰고 추천 팀 바로 받기")}</button>}
      </div>
    </section>
  );
}

type Words = { boss: string; lead: string; member: string };
function TeamEditor({ org, words, onChange, onBack, onNext }: { org: Org; words: Words; onChange: (o: Org) => void; onBack: () => void; onNext: () => void }) {
  const upd = (i: number, p: Partial<Member>) => onChange({ ...org, members: org.members.map((m, k) => (k === i ? { ...m, ...p } : m)) });
  const names = [org.lead.name, ...org.members.map((m) => m.name)].map((n) => n.trim());
  const dupes = names.filter((n, i) => n && names.indexOf(n) !== i);
  const hasReviewer = org.members.some((m) => REVIEWER_RE.test(`${m.field} ${m.role}`));
  const problems = [
    ...(org.members.length < 2 ? [tx("{0} 2명 이상 있어야 해요.", [josa(words.member, "은/는")])] : []),
    ...(names.some((n) => !n) ? [tx("이름이 빈 칸인 사람이 있어요.")] : []),
    ...(dupes.length ? [tx("이름이 겹쳐요: {0}", [[...new Set(dupes)].join(", ")])] : []),
    ...(names.includes("아틀라스") ? [tx("‘아틀라스’는 인사팀 이름이라 쓸 수 없어요.")] : []),
    ...(org.members.some((m) => !m.field.trim() || !m.role.trim()) ? [tx("분야나 하는 일이 빈 칸인 사람이 있어요.")] : []),
  ];
  // 개발처럼 일이 많은 분야는 같은 분야를 여러 명 둘 수 있다 (팀장이 일을 나눠 동시에 맡겨요)
  const presets = FIELD_PRESETS[org.kind].filter((p) => moreRoles(p.field) || !org.members.some((m) => m.field === p.field));
  const sameCount = (f: string) => org.members.filter((m) => m.field === f).length;
  const add = (p: Member) => {
    const name = NAME_POOL.find((n) => !names.includes(n)) ?? "";
    onChange({ ...org, members: [...org.members, { ...p, name }] });
  };
  return (
    <section style={{ display: "grid", gap: 18 }}>
      <div>
        <h1>{tx("{0} 1명, {1} {2}명을 추천했어요", [words.lead, words.member, org.members.length])}</h1>
        <p className="sub">{tx("이름·분야·하는 일을 눌러서 고칠 수 있어요. {0}님은 {1}에게만 말하면 돼요.", [words.boss, words.lead])}</p>
      </div>
      <label className="field" style={{ maxWidth: 420 }}>{tx("{0} 이름", [org.kind === "university" ? tx("학교") : tx("회사")])}
        <input className="input" value={org.org_name} maxLength={40} onChange={(e) => onChange({ ...org, org_name: e.target.value })} />
      </label>

      <div className="leadcard">
        <span className="lav"><Avatar n={5} /></span>
        <div className="lfields">
          <span className="pill acc">{tx("{0} · 대화 상대", [words.lead])}</span>
          <input className="input big" aria-label={tx("{0} 이름", [words.lead])} value={org.lead.name} maxLength={20} onChange={(e) => onChange({ ...org, lead: { ...org.lead, name: e.target.value } })} />
          <input className="input" aria-label={tx("팀 목표")} value={org.lead.mission} maxLength={120} onChange={(e) => onChange({ ...org, lead: { ...org.lead, mission: e.target.value } })} />
        </div>
      </div>

      <div className="mlist">
        <div className="row"><b>{tx("{0} {1}명", [words.member, org.members.length])}</b><small className="muted">{tx("{0} 분야를 보고 일을 나눠 줘요", [josa(words.lead, "이/가")])}</small></div>
        <TierMap people={org.members.map((m, i) => ({ name: m.name, field: m.field, tier: m.model_tier, avatar: AVATARS[i % AVATARS.length] }))} />
        <div className="mcards">
        {org.members.map((m, i) => (
          <div className="mcard" key={i}>
            <div className="mtop">
              <span className="mav"><Avatar n={AVATARS[i % AVATARS.length]} /></span>
              <label className="field">{tx("이름")}<input className="input" value={m.name} maxLength={20} onChange={(e) => upd(i, { name: e.target.value })} placeholder={tx("이름")} /></label>
              <label className="field">{tx("분야")}<input className="input" value={m.field} maxLength={20} onChange={(e) => upd(i, { field: e.target.value })} placeholder={tx("분야")} list="fields" /></label>
              <button className="iconbtn" aria-label={tx("{0} 빼기", [m.name || "이 팀원"])} disabled={org.members.length <= 2} onClick={() => onChange({ ...org, members: org.members.filter((_, k) => k !== i) })}><Icon name="trash" size={18} /></button>
            </div>
            <label className="field">{tx("하는 일")}<textarea className="input mrole" rows={2} value={m.role} maxLength={200} onChange={(e) => upd(i, { role: e.target.value.replace(/\n/g, " ") })} placeholder={tx("하는 일")} /></label>
            <div className="field">{tx("이 일을 맡을 AI")}<TierPicker value={m.model_tier} field={m.field} role={m.role} onChange={(t) => upd(i, { model_tier: t })} /></div>
          </div>
        ))}
        </div>
        <datalist id="fields">{FIELD_PRESETS[org.kind].map((p) => <option key={p.field} value={p.field} />)}</datalist>
        {org.members.length < 8 && (
          <div className="chips">
            {presets.slice(0, 5).map((p) => {
              const n = sameCount(p.field);
              return <button key={p.field} className="chip" onClick={() => add(n ? { ...p, role: moreRoles(p.field)?.[n - 1] ?? p.role } : p)}><Icon name="plus" size={14} />{n ? tx("{0} 1명 더", [p.field]) : p.field}</button>;
            })}
            <button className="chip" onClick={() => add({ name: "", field: "", role: "", model_tier: "light" })}><Icon name="plus" size={14} />{tx("직접 추가")}</button>
          </div>
        )}
        {!hasReviewer && <div className="notice soft">{tx("검수 담당이 없으면 다른 팀원이나 {0} 결과물을 확인해요. [+ 검수]를 추가하면 더 꼼꼼해요.", [josa(words.lead, "이/가")])}</div>}
      </div>
      {problems.length > 0 && <div className="notice">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      <div className="row">
        <button className="btn ghost big" onClick={onBack}>{tx("뒤로")}</button>
        <button className="btn yellow big" disabled={problems.length > 0} onClick={onNext}>{tx("다음: 조직도 보기")}</button>
      </div>
    </section>
  );
}

export function OrgChart({ org, boss, lead = tx("팀장") }: { org: Org; boss: string; lead?: string }) {
  return (
    <div className="orgchart v10">
      <div className="oc-boss">{tx("{0} (나)", [boss])}<small>{org.org_name}</small></div>
      <div className="oc-stem" />
      <div className="oc-lead"><span className="ocav"><Avatar n={5} /></span><b>{org.lead.name}</b><small>{lead}</small></div>
      <div className="oc-stem" />
      <div className="oc-row">
        {org.members.map((m, i) => (
          <div className="oc-node" key={i}>
            <div className="box">
              <Avatar n={AVATARS[i % AVATARS.length]} />
              <b>{m.name}</b>
              <span className="t">{m.field}</span>
              <span className="ocrole">{m.role}</span>
              <TierBadge tier={m.model_tier} />
            </div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 16, marginBottom: 0 }}>{tx("인사팀")}{" "}<b>{tx("아틀라스")}</b>{tx("가 출퇴근과 AI 사용량을 관리해요")}</p>
    </div>
  );
}
