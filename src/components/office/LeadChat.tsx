"use client";
import { trDeep, tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { FilePicker, useFiles, type RefFile } from "../Files";
import { Icon } from "../Icon";
import { api } from "../ui";
import { DocViewer, useSendPicker } from "./Drawers";
import { ACTIVITY_LABEL, APPROVAL_LABEL, chainOf, stepState, timeAgo, type Approval, type OfficeState, type StateBot, type Task, runState } from "./types";

type Msg = { id: number; author: "user" | "bot" | "system"; content: string; task_id: string | null; file_ids?: string[]; created_at: string };

// 팀원 분야에 맞춘 '눌러서 보내는' 예시
const FIELD_EX: [RegExp, string][] = trDeep([
  [/개발|제작|엔지니어/, "로그인 화면 만들어줘"],
  [/리서치|기획|조사|연구/, "경쟁사 3곳 조사해줘"],
  [/마케팅|홍보|카피/, "인스타 홍보 문구 3개 써줘"],
  [/디자인/, "앱 첫 화면 디자인 시안 만들어줘"],
  [/데이터|분석/, "지난달 매출 분석해줘"],
  [/고객|지원|CS/, "고객 문의 답장 초안 써줘"],
  [/강의|교수/, "파이썬 1주차 강의안 만들어줘"],
  [/실습|조교/, "실습 문제 5개 만들어줘"],
  [/상담|멘토/, "신입생 상담 계획 세워줘"],
  [/행정|입학/, "입학 안내문 써줘"],
]);
function examples(team: StateBot[], uni: boolean): string[] {
  const out: string[] = [];
  for (const m of team) {
    const hit = FIELD_EX.find(([re]) => re.test(m.field ?? m.title));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  const combo = uni ? tx("강의안 만들고 실습 문제도 만들어줘") : tx("경쟁사 조사하고 홍보 문구 써줘");
  return [combo, ...out].slice(0, 4);
}

/**
 * 팀장과의 대화방 (앱의 첫 화면)
 * - 대표는 팀장 한 명하고만 이야기한다. 팀장이 일을 나눠 팀원에게 맡긴다.
 * - 팀장이 일을 맡기면 대화 안에 '작업 카드'가 생겨서 누가 무엇을 하는지, 누가 확인하는지 실시간으로 보인다.
 * - 결재가 필요하면 카드 안에서 바로 승인·반려한다.
 */
export function LeadChat({ st, lead, onCall, onMember, onAction, toast, onApprovals }: {
  st: OfficeState; lead: StateBot; onCall: () => void; onMember: (id: string) => void;
  onAction: (k: "meeting" | "recipes" | "routines") => void; toast: (m: string) => void; onApprovals: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [plus, setPlus] = useState(false);
  // 이번 말과 함께 보낼 파일 (고르지 않은 파일도 팀은 모두 참고해요)
  const [picked, setPicked] = useState<RefFile[]>([]);
  const [picker, setPicker] = useState(false);
  const { files: allFiles, load: reloadFiles } = useFiles();
  const fname = (id: string) => allFiles?.find((f) => f.id === id)?.name ?? picked.find((f) => f.id === id)?.name ?? tx("지운 파일");
  const last = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const uni = st.tenant.kind === "university";
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const reviewer = team.find((b) => /검수|QA|품질|채점|평가/.test(b.field ?? ""));
  const boss = uni ? tx("총장") : tx("대표");

  useEffect(() => {
    let live = true;
    last.current = 0;
    setMsgs([]);
    const load = async () => {
      try {
        const r = await api<{ messages: Msg[] }>(`/api/bots/${lead.id}/messages?after=${last.current}`);
        if (!live || !r.messages.length) return;
        last.current = r.messages[r.messages.length - 1].id;
        if (r.messages.some((m) => m.author === "bot")) setWaiting(false);
        setMsgs((m) => [...m, ...r.messages.filter((x) => !m.some((y) => y.id === x.id))]);
      } catch { /* 다음 차례에 다시 */ }
    };
    load();
    const t = setInterval(load, 1300);
    return () => { live = false; clearInterval(t); };
  }, [lead.id]);
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs.length, waiting]);
  // 답이 너무 오래 안 오면 '생각 중' 표시를 거둔다
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setWaiting(false), 45000); return () => clearTimeout(t); }, [waiting]);

  async function send(t: string) {
    const v = t.trim();
    if (!v || sending) return;
    setSending(true);
    try { await api(`/api/bots/${lead.id}/messages`, "POST", { text: v, file_ids: picked.map((f) => f.id) }); setText(""); setPicked([]); setWaiting(true); }
    catch (e) { toast((e as Error).message); }
    finally { setSending(false); }
  }

  const taskIds = new Set(msgs.map((m) => m.task_id).filter(Boolean));
  const lastCard = new Map<string, number>();
  msgs.forEach((m, i) => { if (m.author === "bot" && m.task_id) { const c = chainOf(st.tasks, m.task_id); if (c.length) lastCard.set(c[0].id, i); } });
  // 대화 카드에 안 보이는 결재(예: 팀원 내보내기)는 위에 고정
  const loose = st.approvals.filter((a) => !a.task_id || !taskIds.has(a.task_id));
  const a = ACTIVITY_LABEL[lead.activity] ?? ACTIVITY_LABEL.idle;
  const busyN = team.filter((b) => b.activity === "working").length;

  return (
    <section className="lchat" aria-label={tx("{0} 팀장과 대화", [lead.name])}>
      <header className="lhead">
        <span className="lface"><Avatar n={lead.avatar} /><i className={`dot ${lead.activity}`} /></span>
        <button className="lwho" onClick={() => onMember(lead.id)}>
          <b>{lead.name} <small>{uni ? tx("학과장") : tx("팀장")}</small></b>
          <small className="muted">{waiting ? tx("답장을 쓰는 중…") : busyN ? tx("팀원 {0}명 일하는 중", [busyN]) : a.t === tx("쉬는 중") ? tx("팀원 {0}명과 대기 중", [team.length]) : a.t}</small>
        </button>
        <span className="spacer" />
        <button className="iconbtn acc" onClick={onCall} aria-label={tx("{0}에게 전화", [lead.name])}><Icon name="phone" /></button>
      </header>

      {loose.length > 0 && (
        <button className="pinbar" onClick={onApprovals}>
          <Icon name="stamp" size={18} /><span><b>{tx("결재 {0}건", [loose.length])}</b> · {loose[0].summary}</span><Icon name="chevron" size={16} />
        </button>
      )}

      <div className="lbody" ref={log}>
        <div className="lwelcome">
          <div className="teamfaces">
            <span className="tf lead"><Avatar n={lead.avatar} /></span>
            {team.slice(0, 6).map((m) => <span key={m.id} className="tf"><Avatar n={m.avatar} /></span>)}
          </div>
          <b>{tx("{0} {1}과 팀원 {2}명", [lead.name, uni ? tx("학과장") : tx("팀장"), team.length])}</b>
          <span className="muted">{team.map((m) => `${tx(m.field ?? m.title)} ${m.name}`).join(" · ")}</span>
        </div>
        <Bubble who="bot" lead={lead}>
          {reviewer
            ? tx("안녕하세요, {0}님. {1} {2}. 할 일은 저에게만 말씀해 주세요. 알맞은 팀원에게 나눠 맡기고, {3} 확인한 뒤 결과를 보고드릴게요.", [boss, uni ? tx("학과장") : tx("팀장"), josa(lead.name, "이에요/예요"), josa(reviewer.name, "이/가")])
            : tx("안녕하세요, {0}님. {1} {2}. 할 일은 저에게만 말씀해 주세요. 알맞은 팀원에게 나눠 맡기고, 다른 팀원이 확인한 뒤 결과를 보고드릴게요.", [boss, uni ? tx("학과장") : tx("팀장"), josa(lead.name, "이에요/예요")])}
        </Bubble>
        {msgs.map((m, i) => {
          if (m.author === "system") return <div key={m.id} className="sysline">{m.content}</div>;
          const chain = m.author === "bot" && m.task_id ? chainOf(st.tasks, m.task_id) : [];
          // 같은 일의 카드는 가장 최근 보고 아래에 한 번만 보여 준다
          if (chain.length && lastCard.get(chain[0].id) !== i) chain.length = 0;
          return (
            <div key={m.id} className="mgroup">
              <Bubble who={m.author} lead={lead} at={m.created_at}>{m.content}</Bubble>
              {!!m.file_ids?.length && <div className="fchips me">{m.file_ids.map((id) => <span key={id} className="fchip"><Icon name="file" size={14} /><span>{fname(id)}</span></span>)}</div>}
              {chain.length > 0 && <TaskCard chain={chain} st={st} onMember={onMember} toast={toast} />}
            </div>
          );
        })}
        {waiting && <div className="typing" aria-label={tx("답장을 쓰는 중")}><i /><i /><i /></div>}
      </div>

      <div className="lcomposer">
        {msgs.length < 6 && (
          <div className="chips scrollx">{examples(team, uni).map((e) => <button key={e} className="chip" disabled={sending} onClick={() => send(e)}>{e}</button>)}</div>
        )}
        {picked.length > 0 && (
          <div className="fchips">
            {picked.map((f) => <span key={f.id} className="fchip on"><Icon name="file" size={14} /><span>{f.name}</span>
              <button type="button" aria-label={tx("{0} 빼기", [f.name])} onClick={() => setPicked((p) => p.filter((x) => x.id !== f.id))}><Icon name="close" size={12} /></button></span>)}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <button type="button" className="iconbtn" aria-label={tx("더 많은 기능")} aria-expanded={plus} onClick={() => setPlus((x) => !x)}><Icon name={plus ? "close" : "plus"} /></button>
          <button type="button" className={`iconbtn ${picked.length ? "acc" : ""}`} aria-label={tx("파일 고르기·올리기")} title={tx("파일 고르기·올리기")} onClick={() => setPicker(true)}><Icon name="clip" /></button>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("{0}에게 할 일 말하기", [lead.name])} maxLength={2000} enterKeyHint="send" />
          <button className="btn yellow sendbtn" aria-label={tx("보내기")} disabled={sending || !text.trim()}><Icon name="send" size={18} /></button>
        </form>
        {picker && <FilePicker selected={picked.map((f) => f.id)} toast={toast} onClose={() => { setPicker(false); reloadFiles(); }} onChange={(_, fs) => setPicked(fs)} />}
        {plus && (
          <div className="plusrow">
            <button onClick={() => { setPlus(false); onAction("meeting"); }}><Icon name="users" size={18} />{tx("팀 회의")}</button>
            <button onClick={() => { setPlus(false); onAction("recipes"); }}><Icon name="layers" size={18} />{tx("레시피로 맡기기")}</button>
            <button onClick={() => { setPlus(false); onAction("routines"); }}><Icon name="clock" size={18} />{tx("매일 하는 일")}</button>
          </div>
        )}
      </div>
    </section>
  );
}

function Bubble({ who, lead, at, children }: { who: "user" | "bot" | "system"; lead: StateBot; at?: string; children: React.ReactNode }) {
  if (who === "user") return <div className="bub me"><span>{children}</span>{at && <time>{timeAgo(at)}</time>}</div>;
  return (
    <div className="bub them">
      <span className="bface"><Avatar n={lead.avatar} /></span>
      <span>{children}</span>{at && <time>{timeAgo(at)}</time>}
    </div>
  );
}

/** 팀장이 나눠 준 일: 단계마다 맡은 팀원, 지금 상태, 결과물, 결재 */
export function TaskCard({ chain, st, onMember, toast }: { chain: Task[]; st: OfficeState; onMember: (id: string) => void; toast: (m: string) => void }) {
  const [doc, setDoc] = useState<string | null>(null);
  const done = chain.filter((t) => t.status === "done").length;
  const failed = chain.some((t) => t.status === "failed");
  return (
    <div className={`tcard ${failed ? "bad" : done === chain.length ? "ok" : ""}`}>
      <div className="tchead">
        <Icon name="board" size={16} /><b>{chain[0].project || tx("맡긴 일")}</b><span className="spacer" />
        <span className="muted">{failed ? tx("멈췄어요") : done === chain.length ? tx("모두 끝") : tx("{0}/{1} 단계", [done, chain.length])}</span>
      </div>
      <div className="progress thin"><i style={{ width: `${(done / chain.length) * 100}%` }} /></div>
      {chain.map((t, i) => {
        const s = stepState(t);
        const owner = st.bots.find((b) => b.id === t.owner_id);
        const appr = t.status === "awaiting_approval" ? st.approvals.find((a) => a.task_id === t.id) : undefined;
        return (
          <div key={t.id} className="tstep">
            <button className="tsface" onClick={() => owner && onMember(owner.id)} aria-label={tx("{0} 보기", [t.owner])}>
              <Avatar n={owner?.avatar ?? 0} />{s.cls === "acc" && <i className="pulse" />}
            </button>
            <div className="tsbody">
              <span className="tsline"><b>{t.title}</b></span>
              <span className="muted">{tx("{0}단계 · {1}{2}{3}", [(t.group_id ? t.stage ?? 0 : i) + 1, t.owner, t.owner_field ? ` (${t.owner_field})` : "", t.reviewer && t.status !== "in_progress" ? tx(" → {0} 확인", [t.reviewer]) : ""])}</span>
              {t.review_note && t.status !== "in_progress" && <span className="tsnote">“{t.review_note}”</span>}
              <span className="row" style={{ gap: 6 }}>
                <span className={`pill ${s.cls}`}>{s.label}</span>
                {t.group_id && chain.some((o) => o.id !== t.id && o.stage === t.stage) && <span className="pill" title={tx("같은 단계의 팀원들이 동시에 나눠서 해요")}><Icon name="users" size={13} />{tx("동시에")}</span>}
                {(() => { const r = runState(t.run); return r && <span className={`pill ${r.cls}`} title={tx("1회용 샌드박스에서 실제로 실행한 결과")}><Icon name="code" size={13} />{r.label}</span>; })()}
                {!!t.handoffs && <span className="pill" title={tx("분야가 맞는 팀원에게 넘긴 횟수")}>{tx("넘김 {0}번", [t.handoffs])}</span>}
                {t.deliverable_id && <button className="btn ghost tiny" onClick={() => setDoc(t.deliverable_id)}><Icon name="book" size={14} />{tx("결과물 보기")}</button>}
              </span>
              {appr && <InlineApproval a={appr} toast={toast} />}
            </div>
          </div>
        );
      })}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

export function InlineApproval({ a, toast }: { a: Approval; toast: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [rej, setRej] = useState(false);
  const [note, setNote] = useState("");
  const sp = useSendPicker(a);
  async function decide(approve: boolean) {
    setBusy(true);
    try {
      await api(`/api/approvals/${a.id}`, "POST", { approve, note: note.trim() || undefined, ...(approve ? sp.body : {}) });
      toast(approve ? tx("승인했어요. 팀장이 마무리할게요.") : note.trim() ? tx("반려했어요. 의견대로 다시 해 올게요.") : tx("반려했어요. 이 일은 여기서 멈춰요."));
    } catch (e) { toast((e as Error).message); setBusy(false); }
  }
  return (
    <div className="iappr">
      <span><span className="pill warn">{APPROVAL_LABEL[a.kind] ?? a.kind}</span> {a.summary}</span>
      {!rej && sp.ui}
      {rej && <input className="input" autoFocus placeholder={tx("무엇을 고치면 될까요? (비우면 멈춰요)")} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />}
      <span className="row" style={{ gap: 6 }}>
        <button className="btn yellow small" disabled={busy || sp.blocked} onClick={() => decide(true)}><Icon name="check" size={15} />{sp.sending ? tx("승인하고 보내기") : tx("승인")}</button>
        {rej ? <button className="btn danger small" disabled={busy} onClick={() => decide(false)}>{tx("반려 보내기")}</button>
          : <button className="btn ghost small" disabled={busy} onClick={() => setRej(true)}>{tx("반려")}</button>}
      </span>
    </div>
  );
}
