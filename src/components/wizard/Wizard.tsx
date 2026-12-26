"use client";
import { trDeep, tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { KIND_ICON } from "../projects/Projects";
import { AREAS, INDUSTRIES } from "@/lib/org/areas";
import { KIND_IDS, KINDS } from "@/lib/org/kinds";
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
const NAME_POOL = trDeep(["누리", "다온", "라온", "마루", "보라", "새봄", "아라", "하람", "가람", "솔", "별", "단비"]);
type Chat = { who: "atlas" | "me"; text: string };
/** 추천 팀(서버의 한국어 기본값)을 지금 언어로 바꿔서 받기. 진짜 AI가 만든 팀은 이미 그 언어라 그대로 */
type Saved = { stage: number; kind: Kind; name: string; goal: string; sessionId: string | null; chat: Chat[]; choices: string[]; why?: string; pick?: number; asked: number; field?: string; scope?: string[]; org: Org | null; started?: string; rules?: Rules };
/** 하던 곳을 프로젝트마다 따로 기억한다 */
const keyOf = (id: string) => `orchestra.wizard.${id}`;
const blank: Saved = { stage: 0, kind: "company", name: "", goal: "", sessionId: null, chat: [], choices: [], asked: 0, org: null };
/** 인터뷰를 시작할 때 적은 내용. 그대로면 '다음'을 눌러도 처음부터 다시 묻지 않고 이어서 해요 */
const startKey = (s: Pick<Saved, "kind" | "name" | "goal" | "field" | "scope">) => JSON.stringify([s.kind, s.name.trim(), s.goal.trim(), s.field ?? "", s.scope ?? null]);

export function Wizard() {
  const [s, setS] = useState<Saved>(blank);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mock, setMock] = useState(false);
  const [sure, setSure] = useState(false);
  const [aiCount, setAiCount] = useState(0);
  const [note, setNote] = useState("");
  const [pid, setPid] = useState("");
  const set = (p: Partial<Saved>) => setS((o) => ({ ...o, ...p }));

  useEffect(() => {
    (async () => {
      type Me = { user: unknown; workspace: { id: string; name: string; kind: Kind; goal: string; ready: boolean } | null };
      let me = await api<Me>("/api/me").catch(() => ({ user: null, workspace: null }));
      if (!me.user) { go("/signup"); return; }
      if (me.workspace?.ready && !hasQuery("redo")) { go("/office"); return; }
      // 가입 직후 순서: 워크스페이스 → AI 연결 → 조직 만들기
      if (!me.workspace) { await api("/api/workspace", "POST").catch(() => {}); me = await api<Me>("/api/me").catch(() => me); }
      const id = me.workspace?.id ?? "";
      setPid(id);
      let saved = blank;
      // 다시 만들 때와 이름·목표만 정해 둔 프로젝트는 적어 둔 내용을 채워서 시작한다
      if (me.workspace?.goal) saved = { ...blank, kind: me.workspace.kind, name: me.workspace.name, goal: me.workspace.goal };
      try { const raw = localStorage.getItem(keyOf(id)); if (raw && !hasQuery("redo")) saved = { ...blank, ...JSON.parse(raw) }; } catch {}
      const ai = await api<{ connections: { enabled: boolean }[]; server_key: boolean; local: boolean }>("/api/ai").catch(() => ({ connections: [], server_key: false, local: false }));
      const n = ai.connections.filter((c) => c.enabled).length + (ai.local ? 1 : 0);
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
  useEffect(() => { if (loaded && pid) try { localStorage.setItem(keyOf(pid), JSON.stringify(s)); } catch {} }, [s, loaded, pid]);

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
    const r = await api<{ sessionId: string; question: string; choices: string[]; why?: string; pick?: number; summary?: string; asked: number; mock: boolean }>("/api/onboarding", "POST",
      { kind: s.kind, name: s.name.trim(), goal: s.goal.trim(), field: s.field || undefined, scope: scopeOf(s) });
    setMock(r.mock);
    set({ stage: 1, sessionId: r.sessionId, chat: [{ who: "me", text: s.goal.trim() }, ...(r.summary ? [{ who: "atlas" as const, text: tx("먼저 이 분야를 살펴봤어요. {0}", [tx(r.summary)]) }] : []), { who: "atlas", text: tx(r.question) }], choices: r.choices.map((c) => tx(c)), why: r.why ? tx(r.why) : "", pick: r.pick ?? -1, asked: r.asked, org: null, started: startKey(s) });
  });

  const answer = (text: string) => run(async () => {
    const chat: Chat[] = [...s.chat, { who: "me", text }];
    set({ chat, choices: [] });
    const r = await api<{ question: string | null; choices: string[]; why?: string; pick?: number; asked?: number; org: Org | null; mock: boolean }>("/api/onboarding/answer", "POST", { sessionId: s.sessionId, text });
    setMock(r.mock);
    if (r.org) set({ chat: [...chat, { who: "atlas", text: tx("좋아요. 이 일에 맞는 팀을 짜 봤어요. 자유롭게 고쳐 보세요.") }], org: trOrg({ ...r.org, org_name: s.name.trim() || r.org.org_name }), asked: Math.max(s.asked, 6) });
    else set({ chat: [...chat, { who: "atlas", text: tx(r.question!) }], choices: r.choices.map((c) => tx(c)), why: r.why ? tx(r.why) : "", pick: r.pick ?? -1, asked: r.asked ?? s.asked + 1 });
  });

  const usePreset = () => run(async () => {
    const r = await api<{ org: Org }>("/api/onboarding/preset", "POST", { sessionId: s.sessionId });
    set({ org: trOrg({ ...r.org, org_name: s.name.trim() || r.org.org_name }), stage: 2 });
  });

  const approve = () => run(async () => {
    await api("/api/onboarding/approve", "POST", { sessionId: s.sessionId, org: s.org, rules: s.rules ?? DEFAULT_RULES });
    try { localStorage.removeItem(keyOf(pid)); } catch {}
    go("/office");
  });

  if (!loaded) return <div className="wrap muted">{tx("불러오는 중…")}</div>;
  const info = KINDS[s.kind], words = info.words;
  const stepIdx = s.stage < 0 ? 0 : s.stage <= 1 ? 1 : s.stage;

  return (
    <>
      <header className="topnav">
        <Logo /><span className="spacer" />
        <button className="btn plain" onClick={() => go("/")}><Icon name="board" size={18} />{tx("프로젝트 목록")}</button>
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
              <h1>{tx("누구를 위한 일인가요?")}</h1>
              <p className="sub">{tx("하나를 골라 주세요. 종류에 맞는 팀과 예시를 준비해 드려요.")}</p>
              <div className="kinds" role="radiogroup" aria-label={tx("프로젝트 종류")}>
                {KIND_IDS.map((k) => (
                  <button type="button" role="radio" aria-checked={s.kind === k} key={k} className={`kind ${s.kind === k ? "on" : ""}`} onClick={() => set({ kind: k, field: "", scope: undefined })}>
                    <span className="fic"><Icon name={KIND_ICON[k]} size={22} /></span>
                    <b>{KINDS[k].label}</b><span className="who">{KINDS[k].who}</span><small>{KINDS[k].desc}</small>
                  </button>
                ))}
              </div>
              <p className="muted kindnot"><Icon name="help" size={16} />{info.not}</p>
            </div>
            <FieldPicker key={s.kind} kind={s.kind} value={s.field ?? ""} onPick={(field) => {
              // 이름과 목표가 비어 있거나 자동으로 채운 것이면 고른 분야로 채워 준다 (직접 쓴 글은 건드리지 않는다)
              const auto = (f: string) => autoGoal(f);
              const mine = s.goal.trim() && s.goal !== auto(s.field ?? "") && !info.goals.some((g) => g.goal === s.goal);
              const named = s.name.trim() && s.name !== s.field && !KIND_IDS.some((k) => KINDS[k].goals.some((g) => g.name === s.name));
              set({ field, ...(mine ? {} : { goal: field ? auto(field) : "" }), ...(named ? {} : { name: field.slice(0, 40) }) });
            }} />
            <ScopePicker kind={s.kind} value={s.scope} onChange={(scope) => set({ scope })} />
            <div className="field" style={{ fontSize: 18 }}>{tx("자세한 예시 글로 시작하기 (선택)")}
              <div className="chips">
                {info.goals.map((g) => <button type="button" key={g.t} className={`chip ${s.goal === g.goal ? "on" : ""}`} onClick={() => set({ goal: g.goal, name: !s.name.trim() || KIND_IDS.some((k) => KINDS[k].goals.some((x) => x.name === s.name)) ? g.name : s.name })}>{g.t}</button>)}
              </div>
            </div>
            <label className="field" style={{ fontSize: 18 }}>{tx("이름")}
              <input className="input" maxLength={40} value={s.name} onChange={(e) => set({ name: e.target.value })} placeholder={info.nameEx} />
            </label>
            <label className="field" style={{ fontSize: 18 }}>{tx("어떤 일을 하고 싶어요?")}
              <textarea className="input goalbox" rows={8} maxLength={1500} value={s.goal} onChange={(e) => set({ goal: e.target.value })} placeholder={tx("무엇을 하는지, 지금 상태, 이루고 싶은 목표, 맡길 일, 지켜야 할 조건을 적어 주세요. 위의 예시를 누르고 고쳐 써도 돼요.")} />
            </label>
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
              {(!s.name.trim() || s.goal.trim().length < 2) && <span className="muted">{!s.name.trim() ? tx("이름을 적어 주세요") : tx("하고 싶은 일을 골라 주세요")}</span>}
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
        <p className="sub">{s.org ? tx("질문이 끝났어요. 추천 팀을 확인해 보세요.") : tx("버튼을 누르기만 하면 돼요. 필요한 것만 물어봐요 (많아야 6개). 잘 모르면 추천을 고르세요.")}</p>
        <div className="progress" aria-label={tx("질문 진행")}><i style={{ width: `${s.org ? 100 : Math.min(100, (s.asked / 6) * 100)}%` }} /></div>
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
          {s.why && <p className="muted" style={{ margin: 0 }}>{tx("왜 묻나요?")} {s.why}</p>}
          {s.choices.length > 0 && <div className="chips">
            {s.choices.map((c, i) => <button key={c} className="chip" style={{ fontSize: 17 }} onClick={() => onAnswer(c)}>{c}{i === s.pick && <span className="rec">{tx("추천")}</span>}</button>)}
            <button className="chip unsure" style={{ fontSize: 17 }} onClick={() => onAnswer((s.pick ?? -1) >= 0 && s.choices[s.pick!] ? tx("잘 모르겠어요. 추천대로 할게요: {0}", [s.choices[s.pick!]]) : tx("잘 모르겠어요. 알아서 정해 주세요."))}>{tx("잘 모르겠어요")}</button>
          </div>}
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

const autoGoal = (field: string) => field ? tx("{0}: 처음부터 끝까지(A부터 Z까지) 맡기고 싶어요.\n- 지금 상태: (예: 준비 중)\n- 3개월 목표: (모르면 비워 두세요. 팀이 제안해요)\n- 조건: 돈 쓰기, 계약, 외부 발송은 내가 승인", [field]) : "";
const scopeOf = (s: Saved) => s.scope ?? AREAS[s.kind].map((a) => a.id);

/** 어떤 분야인지: 묶음별 목록에서 고르거나, 찾거나, 없으면 직접 적는다 */
function FieldPicker({ kind, value, onPick }: { kind: Kind; value: string; onPick: (f: string) => void }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const groups = INDUSTRIES[kind].map((g) => ({ t: g.t, items: [...g.items].filter((i) => !q.trim() || `${i} ${g.t}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.items.length);
  const enter = useRef(false);
  const pick = (t: string) => { if (t.trim()) { onPick(t.trim()); setQ(""); } };
  const shown = q.trim() || all ? groups : groups.slice(0, 4);
  return (
    <div className="field fieldpick" style={{ fontSize: 18 }}>{tx("어떤 분야인가요?")}
      <input className="input" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder={tx("분야 찾기, 없으면 직접 적기 (예: 드론 촬영)")}
        onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); if (e.nativeEvent.isComposing) enter.current = true; else pick(e.currentTarget.value); }}
        onCompositionEnd={(e) => {
          // 한글은 마지막 글자를 조합하는 중에 엔터를 눌러도 한 번에 고른다 (일본어·중국어의 엔터는 글자 변환이라 고르지 않는다)
          const el = e.currentTarget, go = enter.current && /[ㄱ-ㅎㅏ-ㅣ가-힣]$/.test(el.value);
          enter.current = false;
          if (go) setTimeout(() => pick(el.value), 0);
        }} />
      {/* 고른 분야는 목록이 접혀 있어도 늘 보여 준다 */}
      {value && <div className="row" role="status"><small className="muted">{tx("고른 분야")}</small><button type="button" className="chip on" aria-label={tx("{0} 빼기", [value])} onClick={() => onPick("")}>{value} <Icon name="close" size={13} /></button></div>}
      {shown.map((g) => (
        <div key={g.t} className="fgroup"><small>{g.t}</small>
          <div className="chips">{g.items.map((i) => <button type="button" key={i} aria-pressed={value === i} className={`chip ${value === i ? "on" : ""}`} onClick={() => { onPick(value === i ? "" : i); setQ(""); }}>{i}</button>)}</div>
        </div>
      ))}
      {q.trim() && <button type="button" className="btn ghost small" style={{ justifySelf: "start" }} onClick={() => pick(q)}><Icon name="plus" size={15} />{tx("‘{0}’ 그대로 쓰기", [q.trim()])}</button>}
      {!q.trim() && groups.length > 4 && <button type="button" className="btn plain small" style={{ justifySelf: "start" }} onClick={() => setAll(!all)}>{all ? tx("접기") : tx("분야 {0}개 모두 보기", [groups.reduce((n, g) => n + g.items.length, 0)])}</button>}
    </div>
  );
}

/** 팀이 맡을 범위: 처음에는 A부터 Z까지 모두 켜져 있고, 필요 없는 것만 끈다 */
function ScopePicker({ kind, value, onChange }: { kind: Kind; value?: string[]; onChange: (s: string[] | undefined) => void }) {
  const areas = [...AREAS[kind]], on = value ?? areas.map((a) => a.id), full = on.length === areas.length;
  return (
    <div className="field" style={{ fontSize: 18 }}>
      <span className="row"><span>{tx("팀이 맡을 범위")}</span><span className="pill acc">{full ? tx("A부터 Z까지 전부") : tx("{0}/{1}개", [on.length, areas.length])}</span><span className="spacer" />
        <button type="button" className="btn plain small" onClick={() => onChange(full ? [areas[0].id] : undefined)}>{full ? tx("몇 가지만 고르기") : tx("전부 맡기기")}</button></span>
      <div className="scopes">
        {areas.map((a) => {
          const has = on.includes(a.id);
          return <button type="button" key={a.id} aria-pressed={has} className={`scope ${has ? "on" : ""}`} onClick={() => { const n = has ? on.filter((x) => x !== a.id) : [...on, a.id]; if (n.length) onChange(n.length === areas.length ? undefined : n); }}>
            <i>{has && <Icon name="check" size={13} />}</i><span><b>{a.label}</b><small>{a.desc}</small></span></button>;
        })}
      </div>
    </div>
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
  const presets = KINDS[org.kind].fields.filter((p) => moreRoles(p.field) || !org.members.some((m) => m.field === p.field));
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
      <label className="field" style={{ maxWidth: 420 }}>{tx("프로젝트 이름")}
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
        <datalist id="fields">{KINDS[org.kind].fields.map((p) => <option key={p.field} value={p.field} />)}</datalist>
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
