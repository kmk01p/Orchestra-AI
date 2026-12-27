"use client";
import { tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import type { Extra } from "@/lib/guide-text";
import { KINDS } from "@/lib/org/kinds";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { FilePreview } from "../FilePreview";
import { DropHint, FilePicker, useDrop, useFiles, useUpload, type RefFile } from "../Files";
import { Icon } from "../Icon";
import { api, CopyButton, Tip } from "../ui";
import { DocViewer, PluginPlan, useSendPicker } from "./Drawers";
import { MailDrawer } from "./Connect";
import { AskCard, StepsCard, type Suggestions } from "./Suggest";
import { PlanBox, TaskActions, TaskSheet } from "./TaskSheet";
import { ACTIVITY_LABEL, APPROVAL_LABEL, chainOf, dday, isOpen, stepState, timeAgo, type Approval, type OfficeState, type StateBot, type Task, runState } from "./types";

type Msg = { id: number; author: "user" | "bot" | "system"; content: string; task_id: string | null; file_ids?: string[]; extra?: Extra | null; topic?: number | null; created_at: string };
/** 쓰다 만 글: 대화(주제)마다 따로, 이 컴퓨터에만 남긴다 */
type Typing = { text: string; files: RefFile[] };
const readTyping = (k: string): Typing => { try { const d = JSON.parse(localStorage.getItem(k) ?? ""); return { text: String(d.text ?? ""), files: Array.isArray(d.files) ? d.files : [] }; } catch { return { text: "", files: [] }; } };
const saveTyping = (k: string, d: Typing) => { try { if (d.text || d.files.length) localStorage.setItem(k, JSON.stringify(d)); else localStorage.removeItem(k); } catch { /* 무시 */ } };
const short = (t: string, n = 60) => { const s = t.replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n)}…` : s; };

/**
 * 팀장과의 대화방 (앱의 첫 화면)
 * - 대표는 팀장 한 명하고만 이야기한다. 팀장이 일을 나눠 팀원에게 맡긴다.
 * - 팀장이 일을 맡기면 대화 안에 '작업 카드'가 생겨서 누가 무엇을 하는지, 누가 확인하는지 실시간으로 보인다.
 * - 결재가 필요하면 카드 안에서 바로 승인·반려한다.
 */
export function LeadChat({ st, lead, onCall, onMember, onAction, toast, onApprovals, sug, onRoad }: { onRoad: () => void;
  st: OfficeState; lead: StateBot; onCall: () => void; onMember: (id: string) => void;
  onAction: (k: "meeting" | "recipes" | "routines") => void; toast: (m: string) => void; onApprovals: () => void;
  sug: { data: Suggestions | null; load: () => void };
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  // 답글로 이어 가는 주제 (null이면 큰 대화). 쓰다 만 답글이 있으면 다시 왔을 때 그 주제를 연다
  const topicKey = `orchestra.topic.${lead.id}`;
  const [topic, setTopicRaw] = useState<number | null>(() => { try { const t = Number(sessionStorage.getItem(topicKey)) || null; return t && localStorage.getItem(`orchestra.typing.${lead.id}.${t}`) ? t : null; } catch { return null; } });
  const typingKey = (t: number | null) => `orchestra.typing.${lead.id}.${t ?? "main"}`;
  const now = useRef<Typing & { key: string }>({ key: "", text: "", files: [] });
  const [text, setTextRaw] = useState("");
  const [picked, setPickedRaw] = useState<RefFile[]>([]); // 이번 말과 함께 보낼 파일 (고르지 않은 파일도 팀은 모두 참고해요)
  const put = (d: Partial<Typing>) => { Object.assign(now.current, d); const { key, text: t, files } = now.current; setTextRaw(t); setPickedRaw(files); if (key) saveTyping(key, { text: t, files }); };
  const setText = (t: string) => put({ text: t });
  const setPicked = (f: RefFile[] | ((p: RefFile[]) => RefFile[])) => put({ files: typeof f === "function" ? f(now.current.files) : f });
  const openTopic = (t: number | null) => {
    try { if (t) sessionStorage.setItem(topicKey, String(t)); else sessionStorage.removeItem(topicKey); } catch { /* 무시 */ }
    setTopicRaw(t); atEnd.current = true; setTimeout(() => { toEnd(); if (t) box.current?.focus(); }, 30);
  };
  // 화면이 그려지기 전에 되살린다 (쓰던 글이 잠깐 비거나 다른 주제의 글이 보이지 않게)
  useLayoutEffect(() => { const key = typingKey(topic), d = readTyping(key); now.current = { key, ...d }; setTextRaw(d.text); setPickedRaw(d.files); }, [lead.id, topic]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showEx, setShowEx] = useState(false);
  // 프로젝트 목록에서 미리 적어 둔 일이 있으면 입력칸에 옮겨 놓는다 (보내기는 직접)
  useEffect(() => { try { const d = sessionStorage.getItem("orchestra.draft"); if (d) { sessionStorage.removeItem("orchestra.draft"); const k = typingKey(null), old = readTyping(k); saveTyping(k, { ...old, text: [old.text, d].filter(Boolean).join("\n\n") }); if (topic) openTopic(null); else put(readTyping(k)); setTimeout(() => box.current?.focus(), 50); } } catch { /* 무시 */ } }, []);
  /** 자세한 예시를 입력칸에 채운다. 바로 보내지 않고, 고쳐서 보낼 수 있게 한다 */
  const fillAsk = (t: string) => { setText(t); setShowEx(false); setTimeout(() => { const el = box.current; if (el) { el.focus(); el.setSelectionRange(0, 0); el.scrollTop = 0; } }, 30); };
  const [sending, setSending] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [plus, setPlus] = useState(false);
  const [picker, setPicker] = useState(false);
  const { files: allFiles, load: reloadFiles } = useFiles();
  const [view, setView] = useState<string | null>(null);
  const [mail, setMail] = useState(false);
  const up = useUpload((f) => { setPicked((p) => [...p, f]); reloadFiles(); }, toast);
  const drop = useDrop(up.go);
  const box = useRef<HTMLTextAreaElement>(null);
  // 쓰는 만큼 칸이 커진다 (표를 붙여 넣어도 줄이 그대로 보이게)
  useEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight + 2, 220)}px`; }, [text]);
  function paste(e: React.ClipboardEvent) {
    const t = e.clipboardData.getData("text/plain");
    // 글이 없고 파일만 있으면(탐색기에서 복사한 파일) 첨부로. 엑셀은 표와 함께 그림도 주므로 글이 있으면 글을 쓴다
    if (!t.trim()) { const fs = Array.from(e.clipboardData.files); if (fs.length) { e.preventDefault(); up.go(fs); } return; }
    // 아주 긴 표·글은 파일로 바꿔 붙인다 (대화가 읽기 쉽고, 팀원은 전체를 다 본다)
    if (t.length > 6000) {
      e.preventDefault();
      const table = t.split("\n").slice(0, 5).some((l) => l.includes("\t"));
      up.go([new File([t], `${table ? tx("붙여넣은 표") : tx("붙여넣은 글")} ${new Date().toTimeString().slice(0, 5).replace(":", "-")}.${table ? "tsv" : "txt"}`, { type: "text/plain" })]);
      toast(tx("내용이 길어서 파일로 첨부했어요. 무엇을 할지 적어서 보내 주세요."));
    }
  }
  const fname = (id: string) => allFiles?.find((f) => f.id === id)?.name ?? picked.find((f) => f.id === id)?.name ?? tx("지운 파일");
  const last = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const kindInfo = KINDS[st.tenant.kind], words = kindInfo.words;
  const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const reviewer = team.find((b) => /검수|QA|품질|채점|평가/.test(b.field ?? ""));
  const boss = words.boss;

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
  // 새 말이 오면 맨 아래로. 작업 카드·할 일 카드는 말보다 늦게 그려지므로, 아래를 보고 있었다면 그때도 따라 내려간다
  const atEnd = useRef(true);
  const toEnd = () => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; };
  useEffect(() => { atEnd.current = true; toEnd(); }, [msgs.length, waiting]);
  const touched = useRef(0); // 카드를 펼치거나 글을 쓰는 중에는 화면을 움직이지 않는다
  useEffect(() => {
    const el = log.current; if (!el) return;
    const o = new MutationObserver(() => { if (atEnd.current && Date.now() - touched.current > 1500) toEnd(); });
    o.observe(el, { childList: true, subtree: true });
    return () => o.disconnect();
  }, []);
  // 답이 너무 오래 안 오면 '생각 중' 표시를 거둔다
  useEffect(() => { if (!waiting) return; const t = setTimeout(() => setWaiting(false), 45000); return () => clearTimeout(t); }, [waiting]);

  async function send(t: string) {
    const v = t.trim();
    if (!v || sending || up.busy) return;
    setSending(true);
    const key = now.current.key, typed = v === text.trim(); // 쓰던 글을 보낸 것인지, 버튼으로 보낸 말인지
    try {
      await api(`/api/bots/${lead.id}/messages`, "POST", { text: v, file_ids: typed ? picked.map((f) => f.id) : [], ...(topic ? { reply_to: topic } : {}) });
      if (typed) { if (now.current.key === key) { if (now.current.text.trim() === v) put({ text: "", files: [] }); } else saveTyping(key, { text: "", files: [] }); }
      setWaiting(true);
    }
    catch (e) { toast((e as Error).message); }
    finally { setSending(false); }
  }

  // 되물은 질문에 답하기 (질문 카드)
  async function reply(id: number, t: string) {
    try { await api(`/api/bots/${lead.id}/messages`, "POST", { text: t, ask_id: id, ...(topic ? { reply_to: topic } : {}) }); setWaiting(true); } catch (e) { toast((e as Error).message); }
  }
  const lastSteps = msgs.findLastIndex((m) => m.extra?.type === "steps");
  const sugLoad = sug.load;
  useEffect(() => { if (msgs.length) sugLoad(); }, [msgs.length, sugLoad]);

  // 할 일 카드: 말을 걸기 전에는 맨 아래, 대화를 시작한 뒤에는 인사말 바로 밑에 둔다 (팀장의 질문이나 작업 카드를 밀어 올리지 않게)
  const firstSteps = lastSteps < 0 && sug.data && msgs.length < 6 ? <StepsCard data={sug.data} reload={sug.load} toast={toast} onRoad={onRoad} /> : null;
  const talked = msgs.some((m) => m.author === "user");
  const root = topic ? msgs.find((m) => m.id === topic) : undefined;
  const list = topic ? msgs.filter((m) => m.id === topic || m.topic === topic) : msgs;
  const replies = new Map<number, number>();
  for (const m of msgs) if (m.topic) replies.set(m.topic, (replies.get(m.topic) ?? 0) + 1);
  const who = (m: Msg) => (m.author === "user" ? tx("나") : lead.name);
  const taskIds = new Set(msgs.map((m) => m.task_id).filter(Boolean));
  const lastCard = new Map<string, number>();
  list.forEach((m, i) => { if (m.author === "bot" && m.task_id) { const c = chainOf(st.tasks, m.task_id); if (c.length) lastCard.set(c[0].id, i); } });
  // 대화 카드에 안 보이는 결재(예: 팀원 내보내기)는 위에 고정
  const loose = st.approvals.filter((a) => !a.task_id || !taskIds.has(a.task_id));
  const a = ACTIVITY_LABEL[lead.activity] ?? ACTIVITY_LABEL.idle;
  const busyN = team.filter((b) => b.activity === "working").length;

  return (
    <section className="lchat dropzone" aria-label={tx("{0} 팀장과 대화", [lead.name])} {...drop.props}>
      {drop.over && <DropHint text={tx("여기에 놓으면 이번 일에 첨부돼요")} />}
      {mail && <MailDrawer onClose={() => setMail(false)} toast={toast} />}
      {view && <FilePreview id={view} toast={toast} onClose={() => setView(null)} />}
      <header className="lhead">
        <span className="lface"><Avatar n={lead.avatar} /><i className={`dot ${lead.activity}`} /></span>
        <button className="lwho" onClick={() => onMember(lead.id)}>
          <b>{lead.name} <small>{words.lead}</small></b>
          <small className="muted">{waiting ? tx("답장을 쓰는 중…") : busyN ? tx("팀원 {0}명 일하는 중", [busyN]) : a.t === tx("쉬는 중") ? tx("팀원 {0}명과 대기 중", [team.length]) : a.t}</small>
        </button>
        <span className="spacer" />
        <button className="iconbtn acc" onClick={onCall} aria-label={tx("{0}과(와) 화상통화", [lead.name])} title={tx("화상통화")}><Icon name="video" /></button>
      </header>

      {topic && (
        <div className="topicbar">
          <Icon name="reply" size={17} /><span><b>{tx("이 주제로 이어서 대화하는 중")}</b><small>{root ? `${who(root)}: ${short(root.content, 80)}` : ""}</small></span>
          <button type="button" className="btn ghost small" onClick={() => openTopic(null)}>{tx("전체 대화로")}</button>
        </div>
      )}

      {loose.length > 0 && (
        <button className="pinbar" onClick={onApprovals}>
          <Icon name="stamp" size={18} /><span><b>{tx("결재 {0}건", [loose.length])}</b> · {loose[0].summary}</span><Icon name="chevron" size={16} />
        </button>
      )}

      <div className="lbody" ref={log} onPointerDown={() => { touched.current = Date.now(); }} onKeyDown={() => { touched.current = Date.now(); }} onScroll={(e) => { const el = e.currentTarget; atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {!topic && <><div className="lwelcome">
          <div className="teamfaces">
            <span className="tf lead"><Avatar n={lead.avatar} /></span>
            {team.slice(0, 6).map((m) => <span key={m.id} className="tf"><Avatar n={m.avatar} /></span>)}
          </div>
          <b>{tx("{0} {1}과 팀원 {2}명", [lead.name, words.lead, team.length])}</b>
          <span className="muted">{team.map((m) => `${tx(m.field ?? m.title)} ${m.name}`).join(" · ")}</span>
        </div>
        <Bubble who="bot" lead={lead}>
          {reviewer
            ? tx("안녕하세요, {0}님. {1} {2}. 할 일은 저에게만 말씀해 주세요. 알맞은 팀원에게 나눠 맡기고, {3} 확인한 뒤 결과를 보고드릴게요.", [boss, words.lead, josa(lead.name, "이에요/예요"), josa(reviewer.name, "이/가")])
            : tx("안녕하세요, {0}님. {1} {2}. 할 일은 저에게만 말씀해 주세요. 알맞은 팀원에게 나눠 맡기고, 다른 팀원이 확인한 뒤 결과를 보고드릴게요.", [boss, words.lead, josa(lead.name, "이에요/예요")])}
        </Bubble>
        {talked && firstSteps}</>}
        {list.map((m, i) => {
          if (m.author === "system") return <div key={m.id} className="sysline">{m.content}</div>;
          const chain = m.author === "bot" && m.task_id ? chainOf(st.tasks, m.task_id) : [];
          // 같은 일의 카드는 가장 최근 보고 아래에 한 번만 보여 준다
          if (chain.length && lastCard.get(chain[0].id) !== i) chain.length = 0;
          return (
            <div key={m.id} className="mgroup">
              {!topic && m.topic && <button type="button" className={`quote ${m.author === "user" ? "me" : ""}`} title={tx("이 주제만 보기")} onClick={() => openTopic(m.topic!)}><Icon name="reply" size={13} /><span>{(() => { const r = msgs.find((x) => x.id === m.topic); return r ? `${who(r)}: ${short(r.content)}` : tx("이 주제만 보기"); })()}</span></button>}
              <Bubble who={m.author} lead={lead} at={m.created_at} copy={m.content} onReply={topic ? undefined : () => openTopic(m.topic ?? m.id)}>{m.content}</Bubble>
              {!topic && replies.has(m.id) && <button type="button" className={`rcount ${m.author === "user" ? "me" : ""}`} onClick={() => openTopic(m.id)}><Icon name="chat" size={14} />{tx("답글 {0}개 · 이어서 대화하기", [replies.get(m.id)!])}</button>}
              {!!m.file_ids?.length && <div className="fchips me">{m.file_ids.map((id) => <button type="button" key={id} className="fchip" title={tx("{0} 미리보기", [fname(id)])} onClick={() => setView(id)}><Icon name="file" size={14} /><span>{fname(id)}</span></button>)}</div>}
              {m.extra?.type === "ask" && <AskCard ask={m.extra} done={msgs.some((x) => x.id > m.id && x.author === "user" && (x.topic === m.id || (x.topic ?? null) === (m.topic ?? null)))} onSend={(t) => reply(m.id, t)} />}
              {m.extra?.type === "mail" && <button type="button" className="btn yellow small" style={{ justifySelf: "start", marginLeft: 38 }} onClick={() => setMail(true)}><Icon name="mail" size={15} />{tx("내 이메일 연결하기")}</button>}
              {sug.data && m.extra?.type === "steps" && m.id === msgs[lastSteps]?.id && <StepsCard data={sug.data} reload={sug.load} toast={toast} onRoad={onRoad} />}
              {sug.data && (m.extra?.type === "next" || m.extra?.type === "week") && <StepsCard only={m.extra.type === "week" ? m.extra.ids : [m.extra.id]} data={sug.data} reload={sug.load} toast={toast} />}
              {chain.length > 0 && <TaskCard chain={chain} st={st} onMember={onMember} toast={toast} />}
            </div>
          );
        })}
        {!topic && !talked && firstSteps}
        {waiting && <div className="typing" aria-label={tx("답장을 쓰는 중")}><i /><i /><i /></div>}
      </div>

      <div className="lcomposer">
        {(showEx || (msgs.length < 6 && !text && !topic)) && (
          <div className="askex">
            <small className="muted fl">{tx("예시로 시작하기")}<Tip>{tx("예시를 누르면 입력칸에 채워져요. 내용을 고친 뒤 보내세요.")}</Tip></small>
            <div className="chips scrollx">{kindInfo.asks.map((e) => <button type="button" key={e.t} className="chip" title={e.text} disabled={sending} onClick={() => fillAsk(e.text)}>{e.t}</button>)}</div>
          </div>
        )}
        {(picked.length > 0 || up.busy) && (
          <div className="fchips">
            {picked.map((f) => <span key={f.id} className="fchip on"><button type="button" className="fname" title={tx("{0} 미리보기", [f.name])} onClick={() => setView(f.id)}><Icon name="file" size={14} /><span>{f.name}</span></button>
              <button type="button" aria-label={tx("{0} 빼기", [f.name])} onClick={() => setPicked((p) => p.filter((x) => x.id !== f.id))}><Icon name="close" size={12} /></button></span>)}
            {up.busy && <span className="fchip"><span className="spin" aria-hidden /><span>{tx("올리는 중: {0}", [up.busy])}</span></span>}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <button type="button" className="iconbtn" aria-label={tx("더 많은 기능")} aria-expanded={plus} onClick={() => setPlus((x) => !x)}><Icon name={plus ? "close" : "plus"} /></button>
          <button type="button" className={`iconbtn ${picked.length ? "acc" : ""}`} aria-label={tx("파일 고르기·올리기")} title={tx("파일 고르기·올리기")} onClick={() => setPicker(true)}><Icon name="clip" /></button>
<textarea ref={box} className="input" rows={1} value={text} onChange={(e) => setText(e.target.value)} onPaste={paste} placeholder={topic ? tx("이 주제에 답글 쓰기") : tx("{0}에게 할 일 말하기 · 파일은 끌어다 놓기", [lead.name])} maxLength={20000} enterKeyHint="send"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} />
          <button className="btn yellow sendbtn" aria-label={tx("보내기")} disabled={sending || !!up.busy || !text.trim()}><Icon name="send" size={18} /></button>
        </form>
        {picker && <FilePicker selected={picked.map((f) => f.id)} toast={toast} onClose={() => { setPicker(false); reloadFiles(); }} onChange={(_, fs) => setPicked(fs)} />}
        {plus && (
          <div className="plusrow">
            <button onClick={() => { setPlus(false); setShowEx((x) => !x); }}><Icon name="spark" size={18} />{tx("예시 보기")}</button>
            <button onClick={() => { setPlus(false); send(tx("뭐부터 하면 좋을지 추천해 줘")); }}><Icon name="map" size={18} />{tx("할 일 추천받기")}</button>
            <button onClick={() => { setPlus(false); onAction("meeting"); }}><Icon name="users" size={18} />{tx("팀 회의")}</button>
            <button onClick={() => { setPlus(false); onAction("recipes"); }}><Icon name="layers" size={18} />{tx("레시피로 맡기기")}</button>
            <button onClick={() => { setPlus(false); onAction("routines"); }}><Icon name="clock" size={18} />{tx("반복 업무")}</button>
          </div>
        )}
      </div>
    </section>
  );
}

function Bubble({ who, lead, at, copy, onReply, children }: { who: "user" | "bot" | "system"; lead: StateBot; at?: string; copy?: string; onReply?: () => void; children: React.ReactNode }) {
  const tools = <>{onReply && <button type="button" className="copymini replymini" aria-label={tx("답글 달기")} title={tx("답글 달기")} onClick={onReply}><Icon name="reply" size={15} /></button>}{copy && <CopyButton bare text={copy} />}</>;
  if (who === "user") return <div className="bub me"><span>{children}</span>{at && <time>{timeAgo(at)}</time>}{tools}</div>;
  return (
    <div className="bub them">
      <span className="bface"><Avatar n={lead.avatar} /></span>
      <span>{children}</span>{at && <time>{timeAgo(at)}</time>}{tools}
    </div>
  );
}

/** 팀장이 나눠 준 일: 단계마다 맡은 팀원, 지금 상태, 결과물, 결재 */
export function TaskCard({ chain, st, onMember, toast }: { chain: Task[]; st: OfficeState; onMember: (id: string) => void; toast: (m: string) => void }) {
  const [doc, setDoc] = useState<string | null>(null);
  const done = chain.filter((t) => t.status === "done").length;
  const [sheet, setSheet] = useState(false);
  const failed = chain.some((t) => t.status === "failed");
  const cancelled = !failed && chain.some((t) => t.status === "cancelled");
  const open = chain.some(isOpen);
  const due = chain[0].due_at, dd = due && open ? dday(due) : null;
  const plan = chain.find((t) => t.plan)?.plan;
  return (
    <div className={`tcard ${failed ? "bad" : done === chain.length ? "ok" : ""}`}>
      <div className="tchead">
        <Icon name="board" size={16} /><b>{chain[0].project || tx("맡긴 일")}</b><span className="spacer" />
        {dd && <span className={`pill tiny ${dd.cls}`}>{dd.label}</span>}
        <span className="muted">{failed ? tx("멈췄어요") : cancelled ? tx("취소됨") : done === chain.length ? tx("모두 완료") : tx("{0}/{1} 단계", [done, chain.length])}</span>
        <button className="btn plain tiny" onClick={() => setSheet(true)}>{tx("자세히")}</button>
      </div>
      <div className="progress thin"><i style={{ width: `${(chain.reduce((n, t) => n + (t.status === "done" ? 1 : t.sections?.total ? (t.sections.done + t.sections.ok) / (2 * t.sections.total) : 0), 0) / chain.length) * 100}%` }} /></div>
      {plan && open && <PlanBox plan={plan} due={due} />}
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
              <span className="muted">{tx("{0}단계 · {1}{2}{3}", [(t.group_id ? t.stage ?? 0 : i) + 1, t.owner, t.owner_field ? ` (${t.owner_field})` : "", t.reviewer && t.status !== "in_progress" ? tx(" → {0} 검수", [t.reviewer]) : ""])}</span>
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
      <TaskActions tasks={chain} toast={toast} />
      {sheet && <TaskSheet id={chain[0].id} toast={toast} onMember={onMember} onClose={() => setSheet(false)} />}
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
      toast(approve ? tx("승인했어요. 팀장이 마무리할게요.") : note.trim() ? tx("반려했어요. 의견대로 다시 해 올게요.") : a.kind === "plugin_action" ? tx("알겠어요. 바깥 도구에는 아무것도 하지 않아요.") : tx("반려했어요. 이 일은 여기서 멈춰요."));
    } catch (e) { toast((e as Error).message); setBusy(false); }
  }
  return (
    <div className="iappr">
      <span><span className="pill warn">{APPROVAL_LABEL[a.kind] ?? a.kind}</span> {a.summary}</span>
      {a.payload?.actions?.length ? <PluginPlan actions={a.payload.actions} /> : null}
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
