"use client";
import { UsageSetting } from "./Usage";
import { KINDS } from "@/lib/org/kinds";
import { tx } from "@/lib/i18n";
import { readSite } from "@/lib/preview/files";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { fillBlanks, findBlanks, type MailDraft } from "@/lib/mail-text";
import { MailDrawer } from "./Connect";
import { SitePreview } from "./SitePreview";
import { api, CopyButton, Drawer, go, Markdown, Modal, Tip } from "../ui";
import { MIN_TASK_MINUTES, minutesText } from "@/lib/minutes";
import { BUDGETS, CustomRules, MinutesPick } from "../RulesEditor";
import { planRecipe, recipesFor } from "@/lib/org/recipes";
import type { ExportKind } from "@/lib/export-doc";
import { repeatText } from "@/lib/schedule";
import {
  APPROVAL_KIND_LIST, APPROVAL_LABEL, DAY_NAMES, timeAgo, type Approval, type OfficeState,
} from "./types";

// ───────── 결과물 보기 (복사 · 내려받기) ─────────
export function DocViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const [doc, setDoc] = useState<{ title: string; content: string; version: number } | null>(null);
  const [dl, setDl] = useState(false);
  const [busy, setBusy] = useState<ExportKind | "pdf" | "zip" | "">("");
  const [err, setErr] = useState("");
  const site = useMemo(() => (doc ? readSite(doc.content) : null), [doc]);
  // 어떤 사이트의 디자인을 참고했는지 (엔진의 noteDesign이 끝에 적어 둔다)
  const tail = doc?.content.split(`\n## ${tx("참고한 디자인")}\n`), ref = tail && tail.length > 1 ? tail[tail.length - 1].match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/) : null;
  const files = site?.files ?? [], runs = !!site?.pages.length;
  // 완성된 웹페이지면 코드보다 실행 화면을 먼저 보여 준다
  const [pick, setPick] = useState<"run" | "text" | null>(null);
  const [big, setBig] = useState(false);
  const view = !runs ? "text" : pick ?? (site!.full ? "run" : "text");
  const EXPORTS: [ExportKind | "pdf", string][] = [["docx", tx("워드")], ["hwpx", tx("한글")], ["pptx", tx("PPT")], ["xlsx", tx("엑셀")], ["pdf", "PDF"], ["md", tx("글 그대로")]];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { api<{ title: string; content: string; version: number }>(`/api/deliverables/${id}`).then(setDoc).catch(() => onClose()); }, [id]);
  return (
    <Modal wide={!(view === "run")} cls={view === "run" ? `site ${big ? "big" : ""}` : ""} onClose={onClose}>
      {!doc ? <p className="muted">{tx("불러오는 중…")}</p> : (
        <>
          <div className="row">
            <span className="pill">v{doc.version}</span>
            {runs && <div className="seg"><button className={view === "run" ? "on" : ""} aria-pressed={view === "run"} onClick={() => setPick("run")}>{tx("실행 화면")}</button><button className={view === "text" ? "on" : ""} aria-pressed={view === "text"} onClick={() => setPick("text")}>{tx("코드와 설명")}</button></div>}
            {ref && <a className="pill" href={ref[2]} target="_blank" rel="noopener noreferrer">{tx("참고한 디자인: {0}", [ref[1]])}</a>}
            <span className="spacer" />
            <CopyButton text={doc.content} md />
            <button className={`btn small ${dl ? "" : "ghost"}`} aria-expanded={dl} onClick={() => setDl(!dl)}><Icon name="download" size={15} />{tx("내려받기")}</button>
          </div>
          {dl && (
            <div className="exportbar">
              <span className="muted">{tx("어떤 파일로 받을까요?")}</span>
              <div className="chips">
                {EXPORTS.map(([k, label]) => (
                  <button key={k} className="chip" disabled={!!busy} onClick={async () => {
                    setBusy(k); setErr("");
                    try {
                      const { exportDoc, saveFile, printPdf } = await import("@/lib/export-doc");
                      if (k === "pdf") { await printPdf(doc.title, doc.content); setBusy(""); return; }
                      const f = await exportDoc(k, doc.title, doc.content, { sheet: tx("본문"), sub: tx("오케스트라 팀 결과물 · v{0}", [doc.version]) });
                      await saveFile(f.filename, f.blob);
                    } catch (e) { setErr((e as Error).message || tx("파일을 만들지 못했어요. 잠시 뒤 다시 해 보세요.")); }
                    setBusy("");
                  }}><b>{label}</b><small>{k === "pdf" ? tx("인쇄 창에서 저장") : `.${k}`}</small>{busy === k && <span className="spin" aria-hidden />}</button>
                ))}
                {files.length > 0 && <button className="chip" disabled={!!busy} onClick={async () => {
                  setBusy("zip"); setErr("");
                  try { const { zipFiles, saveFile, safeName } = await import("@/lib/export-doc"); await saveFile(`${safeName(doc.title)}.zip`, await zipFiles(files)); }
                  catch (e) { setErr((e as Error).message || tx("파일을 만들지 못했어요. 잠시 뒤 다시 해 보세요.")); }
                  setBusy("");
                }}><b>{tx("코드 파일 {0}개", [files.length])}</b><small>.zip</small>{busy === "zip" && <span className="spin" aria-hidden />}</button>}
              </div>
              {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
            </div>
          )}
          {site?.needsBuild && <div className="notice">{tx("이 결과물은 따로 설치해야 도는 코드(Vue·Svelte 등)라 여기서 바로 실행해 보여 드릴 수 없어요. 팀장에게 “바로 열리는 웹페이지로 만들어 줘”라고 부탁하면 실행 화면을 볼 수 있어요.")}</div>}
          {view === "run" ? <SitePreview site={site!} title={doc.title} big={big} onBig={() => setBig(!big)} /> : <Markdown text={doc.content} />}
        </>
      )}
    </Modal>
  );
}

/** 외부 발송 결재: 연결해 둔 곳(슬랙·카톡·메일) 중 어디로 보낼지 고르는 칸 */
type Link = { kind: string; label: string; ready: boolean };
export function useSendPicker(a: Approval) {
  const ext = a.kind === "external_email";
  const [links, setLinks] = useState<Link[] | null>(null);
  const [draft, setDraft] = useState<MailDraft | null>(null);
  const [send, setSend] = useState({ slack: false, kakao: false, to: "", subject: a.summary, asIs: false });
  const [fill, setFill] = useState<Record<string, string>>({});
  const [connect, setConnect] = useState(false);
  const loadLinks = () => api<{ integrations: Link[] }>("/api/integrations").then((r) => setLinks(r.integrations.filter((x) => x.ready))).catch(() => setLinks([]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ext) return;
    loadLinks();
    api<{ draft: MailDraft | null }>(`/api/approvals/${a.id}`).then(({ draft: d }) => { if (d) { setDraft(d); setSend((x) => ({ ...x, subject: d.subject })); } }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id]);
  const has = (k: string) => !!links?.some((x) => x.kind === k);
  const mail = links?.find((x) => x.kind === "email");
  const toList = send.to.split(/[,\s;]+/).map((x) => x.trim()).filter(Boolean);
  const badTo = toList.some((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
  const text = draft ? fillBlanks(`${send.subject}\n${draft.body}`, fill) : "";
  const left = toList.length && !send.asIs ? findBlanks(text) : [];
  const blocked = ext && (badTo || left.length > 0);
  const sending = ext && (send.slack || send.kakao || toList.length > 0);
  const body = sending ? { send: { slack: send.slack || undefined, kakao: send.kakao || undefined, email: toList.length ? toList : undefined, subject: send.subject.trim() || undefined,
    ...(toList.length ? { fill, as_is: send.asIs || undefined } : {}) } } : {};
  const ui = !ext ? null : (
    <div className="sendto">
      <b style={{ fontSize: 14 }}>{tx("승인하면 어디로 보낼까요?")}</b>
      {links === null ? <small className="muted">{tx("불러오는 중…")}</small> : (
        <>
          {!mail && (
            <>
              <small className="muted">{tx("이메일을 연결하면 승인할 때 바로 보낼 수 있어요. 연결하지 않고 승인하면 보내지 않고 기록만 남겨요.")}</small>
              <button type="button" className="btn small" style={{ justifySelf: "start" }} onClick={() => setConnect(true)}><Icon name="mail" size={15} />{tx("내 이메일 연결하기")}</button>
            </>
          )}
          {(has("slack") || has("kakao")) && <div className="chips">
            {has("slack") && <button type="button" className={`chip ${send.slack ? "on" : ""}`} onClick={() => setSend({ ...send, slack: !send.slack })}>{tx("슬랙")}</button>}
            {has("kakao") && <button type="button" className={`chip ${send.kakao ? "on" : ""}`} onClick={() => setSend({ ...send, kakao: !send.kakao })}>{tx("카카오톡(나에게)")}</button>}
          </div>}
          {mail && (
            <>
              <small className="muted">{tx("보내는 주소: {0}", [mail.label])}</small>
              <input className="input" value={send.to} onChange={(e) => setSend({ ...send, to: e.target.value })} placeholder={tx("메일 받을 사람 (쉼표로 여러 명)")} aria-label={tx("메일 받을 사람 (쉼표로 여러 명)")} inputMode="email" />
              {badTo && <small className="error">{tx("메일 주소를 확인해 주세요.")}</small>}
              {toList.length === 0 ? <small className="muted">{tx("받는 사람을 비워 두면 메일을 보내지 않아요.")}</small> : (
                <>
                  <input className="input" value={send.subject} maxLength={200} onChange={(e) => setSend({ ...send, subject: e.target.value })} placeholder={tx("메일 제목")} aria-label={tx("메일 제목")} />
                  {!!draft?.blanks.length && !send.asIs && (
                    <div className="stack" style={{ gap: 6 }}>
                      <small><b>{tx("빈칸을 채워 주세요")}</b></small>
                      {draft.blanks.map((b) => (
                        <label key={b} className="field">{b}<input className="input" value={fill[b] ?? ""} maxLength={500} onChange={(e) => setFill({ ...fill, [b]: e.target.value })} /></label>
                      ))}
                      {left.length > 0 && <button type="button" className="btn plain small" style={{ justifySelf: "start" }} onClick={() => setSend({ ...send, asIs: true })}>{tx("빈칸이 아니에요. 그대로 보내기")}</button>}
                    </div>
                  )}
                  {draft && <details className="plan"><summary>{tx("보낼 메일 미리 보기")}</summary><div className="mailpre"><b>{fillBlanks(send.subject, fill)}</b><Markdown text={fillBlanks(draft.body, fill)} /></div></details>}
                  {toList.length > 1 && <small className="muted">{tx("{0}명에게 한 통씩 따로 보내서, 서로의 주소는 보이지 않아요.", [toList.length])}</small>}
                </>
              )}
            </>
          )}
        </>
      )}
      {connect && <MailDrawer onClose={() => { setConnect(false); loadLinks(); }} onDone={() => { setConnect(false); loadLinks(); }} toast={() => {}} />}
    </div>
  );
  return { ext, ui, body, blocked, sending };
}

// ✋ 결재함: 되돌릴 수 없는 일만 여기로 온다
export function ApprovalsDrawer({ st, boss, onClose, onDone }: { st: OfficeState; boss: string; onClose: () => void; onDone: (m: string) => void }) {
  return (
    <Drawer title={tx("{0}님 결재함", [boss])} onClose={onClose}
      tip={<>{tx("배포·결제·외부 발송·퇴사처럼")}{" "}<b>{tx("되돌릴 수 없는 일")}</b>{tx("만 여기로 와요. 어떤 일을 결재받을지는")}{" "}<b>{tx("더 보기 › 비용·안전")}</b>{tx("에서 바꿀 수 있어요.")}</>}>
      {st.approvals.length === 0 && <div className="card" style={{ textAlign: "center", padding: 32 }}><div className="cempty-ic"><Icon name="check" size={22} /></div><b>{tx("결재할 일이 없어요")}</b></div>}
      {st.approvals.map((a) => <ApprovalCard key={a.id} a={a} onDone={onDone} />)}
    </Drawer>
  );
}

/** 결재하기 전에, 플러그인에 정확히 무엇을 보내는지 펼쳐 볼 수 있게 */
export function PluginPlan({ actions }: { actions: { plugin: string; tool: string; args: Record<string, unknown>; summary: string }[] }) {
  return (
    <details className="plan">
      <summary>{tx("무엇을 하는지 자세히 보기")}</summary>
      {actions.map((x, i) => (
        <div key={i}><b>{x.plugin} › {x.tool}</b>
          <dl>{Object.entries(x.args).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{(typeof v === "string" ? v : JSON.stringify(v)).replaceAll("{{결과물}}", tx("(결과물 전체 글)")).slice(0, 600)}</dd></div>)}</dl></div>
      ))}
    </details>
  );
}

export function ApprovalCard({ a, onDone }: { a: Approval; onDone: (m: string) => void }) {
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<string | null>(null);
  const sp = useSendPicker(a);
  async function decide(approve: boolean) {
    setBusy(true);
    try {
      await api(`/api/approvals/${a.id}`, "POST", { approve, note: note.trim() || undefined, ...(approve ? sp.body : {}) });
      onDone(approve ? tx("승인했어요. 팀이 마무리할게요.") : note.trim() ? tx("반려했어요. 의견을 반영해서 다시 해 올게요.") : a.kind === "plugin_action" ? tx("알겠어요. 바깥 도구에는 아무것도 하지 않아요.") : tx("반려했어요. 이 일은 여기서 멈춰요."));
    } catch (e) { onDone((e as Error).message); setBusy(false); }
  }
  return (
    <div className="approval">
      <div className="row"><span className="pill yellow">{APPROVAL_LABEL[a.kind] ?? a.kind}</span><span className="muted" style={{ fontSize: 14 }}>{tx("{0} 요청 · {1}", [a.requester, timeAgo(a.created_at)])}</span></div>
      <b style={{ fontSize: 18 }}>{a.summary}</b>
      {a.payload?.review && <div className="notice">{a.payload.reviewer ? tx("{0}의 검수: ", [a.payload.reviewer]) : tx("검수: ")}{String(a.payload.review)}</div>}
      {a.payload?.actions?.length ? <PluginPlan actions={a.payload.actions} /> : null}
      {a.payload?.deliverableId && <button className="btn ghost small" style={{ justifySelf: "start" }} onClick={() => setDoc(String(a.payload.deliverableId))}><Icon name="book" size={15} />{tx("결과물 먼저 보기")}</button>}
      {!rejecting && sp.ui}
      {rejecting && <input className="input" autoFocus placeholder={tx("무엇을 고치면 될까요? (비우면 여기서 멈춰요)")} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />}
      <div className="row">
        <button className="btn yellow big" style={{ flex: 1 }} disabled={busy || sp.blocked} onClick={() => decide(true)}><Icon name="check" size={17} />{sp.sending ? tx("승인하고 보내기") : tx("승인")}</button>
        {rejecting
          ? <button className="btn danger big" disabled={busy} onClick={() => decide(false)}>{tx("반려 보내기")}</button>
          : <button className="btn ghost big" disabled={busy} onClick={() => setRejecting(true)}>{tx("반려")}</button>}
      </div>
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

// 업무 레시피: 여러 팀원이 이어서 하는 일
export function RecipesModal({ st, onClose, onDone }: { st: OfficeState; onClose: () => void; onDone: (m: string) => void }) {
  const list = recipesFor(st.tenant.kind);
  const [pick, setPick] = useState(list[0]?.id ?? "");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const r = list.find((x) => x.id === pick);
  const plan = r ? planRecipe(r, st.bots) : [];
  return (
    <Modal wide onClose={onClose}>
      <h2>{tx("업무 레시피")}<Tip>{tx("여러 팀원이 순서대로 이어서 하는 일을 한 번에 맡겨요. 앞 팀원의 결과물이 다음 팀원에게 자동으로 넘어가요.")}</Tip></h2>
      <div className="recipes">
        {list.map((x) => (
          <button key={x.id} className={`recipe ${pick === x.id ? "on" : ""}`} onClick={() => setPick(x.id)}>
            <span className="fic"><Icon name="layers" /></span><b>{x.name}</b><small>{x.desc}</small>
          </button>
        ))}
      </div>
      {r && (
        <div className="chainview">
          {plan.map((p, i) => (
            <div key={i} className="step">
              <span className="n">{i + 1}</span>
              <div><b>{p.bot?.name ?? tx("담당 없음")}</b><small>{p.title}</small>{p.approval && <span className="pill warn" style={{ marginTop: 4 }}>{tx("결재 후 실행")}</span>}</div>
              {i < plan.length - 1 && <span className="arrow">→</span>}
            </div>
          ))}
          <div className="step"><span className="n"><Icon name="check" size={14} /></span><div><b>{tx("각 단계 검수")}</b><small>{tx("만든 팀원과 다른 팀원이 확인")}</small></div></div>
        </div>
      )}
      <label className="field">{tx("주제")}{" "}<small>{tx("선택 · 예: 겨울 신메뉴")}</small><input className="input" value={topic} maxLength={100} onChange={(e) => setTopic(e.target.value)} /></label>
      {err && <p className="error">{err}</p>}
      <button className="btn yellow big" disabled={busy || !r} onClick={async () => {
        setBusy(true); setErr("");
        try { await api("/api/recipes", "POST", { recipeId: pick, topic: topic.trim() }); onDone(tx("\"{0}\" 레시피를 시작했어요. {1}부터 일해요 ▶", [r!.name, plan[0]?.bot?.name ?? ""])); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{tx("이 레시피로 맡기기")}</button>
    </Modal>
  );
}

// 💬 회의 열기 (참가자 · 주제 · 목표 · 턴 수 · 비판 역할)
export function MeetingModal({ st, onClose, onStarted }: { st: OfficeState; onClose: () => void; onStarted: (id: string) => void }) {
  const staff = st.bots.filter((b) => b.role === "member" && b.status === "active");
  const [pick, setPick] = useState<string[]>([]);
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("");
  const [rounds, setRounds] = useState(2);
  const [critic, setCritic] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const k = KINDS[st.tenant.kind];
  const topics = k.topics;
  const toggle = (id: string) => { setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 4 ? [...p, id] : p)); if (critic === id) setCritic(null); };
  return (
    <Modal onClose={onClose}>
      <h2>{tx("팀 회의 열기")}<Tip>{tx("팀원들이 회의실에 모여 이야기하고, 팀장이 회의록과 후속 할 일을 정리해 대화방으로 보고해요.")}</Tip></h2>
      <div className="field">{tx("누가 참석하나요?")}{" "}<small>{tx("2~4명 · 퇴근한 팀원은 불러와요")}</small>
        <div className="chips">{staff.map((b) => <button key={b.id} className={`chip ${pick.includes(b.id) ? "on" : ""}`} disabled={!["idle", "offline", "arriving"].includes(b.activity)} onClick={() => toggle(b.id)}>{b.name} · {b.field}</button>)}</div>
      </div>
      <div className="field">{tx("무엇에 대해?")}
        <div className="chips">{topics.map((t) => <button key={t} className={`chip ${topic === t ? "on" : ""}`} onClick={() => setTopic(t)}>{t}</button>)}</div>
        <input className="input" value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} placeholder={tx("직접 써도 돼요")} />
      </div>
      <label className="field">{tx("회의 목표")}{" "}<small>{tx("선택 · 예: 할 일 3개 정하기")}</small><input className="input" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} /></label>
      <div className="field"><span className="fl">{tx("한 사람당 몇 번 말할까요?")}<Tip>{tx("많을수록 깊지만 AI를 더 써요")}</Tip></span>
        <div className="chips">{[1, 2, 3].map((n) => <button key={n} className={`chip ${rounds === n ? "on" : ""}`} onClick={() => setRounds(n)}>{n === 1 ? tx("한 번") : tx("{0}번", [n])}</button>)}</div>
      </div>
      {pick.length >= 2 && (
        <div className="field"><span className="fl">{tx("반대 의견 담당")}<Tip>{tx("일부러 약점을 짚어 줘요 (선택)")}</Tip></span>
          <div className="chips">
            <button className={`chip ${!critic ? "on" : ""}`} onClick={() => setCritic(null)}>{tx("없음")}</button>
            {pick.map((id) => <button key={id} className={`chip ${critic === id ? "on" : ""}`} onClick={() => setCritic(id)}>{staff.find((b) => b.id === id)?.name}</button>)}
          </div>
        </div>
      )}
      {err && <p className="error">{err}</p>}
      <button className="btn yellow big" disabled={busy || pick.length < 2 || topic.trim().length < 2} onClick={async () => {
        setBusy(true); setErr("");
        try { const r = await api<{ id: string }>("/api/office/meeting", "POST", { botIds: pick, topic: topic.trim(), goal: goal.trim(), rounds, criticId: critic }); onStarted(r.id); }
        catch (e) { setErr((e as Error).message); setBusy(false); }
      }}>{pick.length < 2 ? tx("팀원을 {0}명 더 골라 주세요", [2 - pick.length]) : topic.trim().length < 2 ? tx("주제를 골라 주세요") : tx("회의 시작")}</button>
    </Modal>
  );
}

type MeetingView = {
  id: string; topic: string; goal: string; status: string; rounds: number; turn: number; critic_id: string | null;
  transcript: { who: string; name: string; text: string; at: string }[];
  summary: { summary: string; decisions: string[]; followups: { owner: string; title: string }[] } | null;
  bots: { id: string; name: string; title: string; avatar: number }[]; task_id: string | null; doc_id: string | null;
};

// 회의실 창: 실시간 대화 · 일시정지 · 끼어들기 · 지금 마무리
export function MeetingRoom({ id, onClose, onBoard }: { id: string; onClose: () => void; onBoard: () => void }) {
  const [m, setM] = useState<MeetingView | null>(null);
  const [text, setText] = useState("");
  const [doc, setDoc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => api<MeetingView>(`/api/meetings/${id}`).then((x) => live && setM(x)).catch(() => {});
    load(); const t = setInterval(load, 1200);
    return () => { live = false; clearInterval(t); };
  }, [id]);
  const ctl = (action: string, t?: string) => api(`/api/meetings/${id}`, "POST", { action, text: t }).catch(() => {});
  if (!m) return <Modal onClose={onClose}><p className="muted">{tx("회의실 여는 중…")}</p></Modal>;
  const total = m.bots.length * m.rounds;
  const live = m.status === "running" || m.status === "paused";
  return (
    <Modal wide onClose={onClose}>
      <div className="row">
        <h2 style={{ fontSize: 22 }}>{m.topic}</h2><span className="spacer" />
        <span className={`pill ${m.status === "running" ? "dark" : m.status === "paused" ? "warn" : m.status === "done" ? "ok" : ""}`}>
          {{ running: tx("진행 중"), paused: tx("일시정지"), summarizing: tx("회의록 쓰는 중"), done: tx("완료"), cancelled: tx("취소됨") }[m.status] ?? m.status}
        </span>
      </div>
      {m.goal && <p className="muted" style={{ margin: 0 }}>{tx("목표: {0}", [m.goal])}</p>}
      <div className="progress"><i style={{ width: `${Math.min(100, (m.turn / Math.max(1, total)) * 100)}%` }} /></div>
      <div className="transcript">
        {m.transcript.map((l, i) => {
          const b = m.bots.find((x) => x.name === l.name);
          return (
            <div key={i} className={`tline ${l.who}`}>
              {l.who === "bot" && <span className="face"><Avatar n={b?.avatar ?? 0} /></span>}
              <div><b>{l.name}{b && b.id === m.critic_id ? <span className="pill" style={{ marginLeft: 6 }}>{tx("반대 의견")}</span> : null}</b><span>{l.text}</span></div>
            </div>
          );
        })}
        {m.status === "running" && m.turn < total && <div className="muted" style={{ fontSize: 14 }}>{tx("… {0} 차례", [m.bots[m.turn % m.bots.length]?.name])}</div>}
      </div>
      {live && (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { ctl("say", text.trim()); setText(""); } }}>
            <input className="input" style={{ flex: 1 }} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={tx("끼어들기: 대표님 의견을 말하면 다음 사람이 반영해요")} />
            <button className="btn" disabled={!text.trim()}>{tx("말하기")}</button>
          </form>
          <div className="row">
            {m.status === "running" ? <button className="btn ghost" onClick={() => ctl("pause")}><Icon name="pause" size={15} />{tx("잠깐 멈추기")}</button> : <button className="btn yellow" onClick={() => ctl("resume")}><Icon name="play" size={15} />{tx("다시 시작")}</button>}
            <button className="btn ghost" onClick={() => ctl("finish")}><Icon name="check" size={15} />{tx("지금 마무리하기")}</button>
            <span className="spacer" />
            <button className="btn plain" onClick={() => { ctl("cancel"); onClose(); }}>{tx("회의 취소")}</button>
          </div>
        </>
      )}
      {m.summary && (
        <div className="card" style={{ display: "grid", gap: 8, background: "var(--soft)", border: 0 }}>
          <b>{tx("회의록")}</b>
          <span>{m.summary.summary}</span>
          <b style={{ fontSize: 14 }}>{tx("결정사항")}</b>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{m.summary.decisions.map((d, i) => <li key={i}>{d}</li>)}</ul>
          <b style={{ fontSize: 14 }}>{tx("후속 할 일 → 작업 탭 ‘시작 대기’")}</b>
          <div className="chips">{m.summary.followups.map((f, i) => <span key={i} className="pill">{f.owner}: {f.title}</span>)}</div>
          <div className="row">
            <button className="btn yellow" onClick={onBoard}><Icon name="board" size={15} />{tx("작업 탭에서 시작하기")}</button>
            {m.doc_id && <button className="btn ghost" onClick={() => setDoc(m.doc_id)}><Icon name="book" size={15} />{tx("회의록 전체 보기")}</button>}
          </div>
        </div>
      )}
      {doc && <DocViewer id={doc} onClose={() => setDoc(null)} />}
    </Modal>
  );
}

// ⏰ 반복 업무
type Routine = { id: string; bot_id: string; bot: string; text: string; at_time: string; days: number[]; month_day: number | null; enabled: boolean; last_run_at: string | null };
export function RoutinesModal({ st, onClose, toast }: { st: OfficeState; onClose: () => void; toast: (m: string) => void }) {
  const lead = st.bots.find((b) => b.role === "lead" && b.status === "active");
  const [list, setList] = useState<Routine[]>([]);
  const [f, setF] = useState<{ botId: string; text: string; at: string; days: number[]; monthDay: number | null }>({ botId: lead?.id ?? "", text: "", at: "09:00", days: [1, 2, 3, 4, 5], monthDay: null });
  const load = () => api<{ routines: Routine[] }>("/api/routines").then((r) => setList(r.routines)).catch(() => {});
  useEffect(() => { load(); }, []);
  const PRESET = [tx("오늘 할 일을 중요한 순서로 5줄로 정리해줘. 기한이 지난 일은 맨 위에 적어줘"), tx("어제 끝난 일, 진행 중인 일, 막힌 일을 표로 정리하고 내가 결정할 일을 따로 적어줘"), tx("이번 주 보고서를 한 장으로 써줘. 한 일, 결과, 다음 주 할 일 3가지를 넣어줘"), tx("우리 분야의 새 소식 5개를 찾아 두 줄로 요약하고 출처 링크를 붙여줘")];
  const DAYSETS: [string, number[]][] = [[tx("평일"), [1, 2, 3, 4, 5]], [tx("매일"), [0, 1, 2, 3, 4, 5, 6]]];
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); load(); } catch (e) { toast((e as Error).message); } };
  return (
    <Modal wide onClose={onClose}>
      <h2>{tx("반복 업무")}<Tip>{tx("한 번만 정해 두면 시키지 않아도 그때마다 알아서 해요. 대화에서 \"매주 월요일 9시에 주간보고 써줘\"라고 말해도 돼요. 컴퓨터가 꺼져 있었으면 켜진 뒤 바로 해요. (서울 시간 기준)")}</Tip></h2>
      {list.map((r) => (
        <div key={r.id} className="routine">
          <div><b>{repeatText({ days: r.days, at: r.at_time, monthDay: r.month_day })}</b><span>“{r.text}”</span>
            <small className="muted">{r.last_run_at ? tx("마지막 실행 {0}", [timeAgo(r.last_run_at)]) : tx("아직 실행 전")}</small></div>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn ghost small" onClick={() => act(() => api(`/api/routines/${r.id}/run`, "POST"), tx("지금 한 번 실행했어요 ▶"))}>{tx("지금 해 보기")}</button>
            <button className={`btn small ${r.enabled ? "" : "ghost"}`} onClick={() => act(() => api(`/api/routines/${r.id}`, "PATCH", { enabled: !r.enabled }), r.enabled ? tx("잠시 껐어요") : tx("다시 켰어요"))}>{r.enabled ? tx("켜짐") : tx("꺼짐")}</button>
            <button className="btn plain small" aria-label={tx("지우기")} onClick={() => act(() => api(`/api/routines/${r.id}`, "DELETE"), tx("지웠어요"))}><Icon name="trash" size={15} /></button>
          </div>
        </div>
      ))}
      <form className="card" style={{ display: "grid", gap: 12 }} onSubmit={(e) => {
        e.preventDefault();
        if (f.text.trim().length < 2) return;
        act(() => api("/api/routines", "POST", { ...f, text: f.text.trim() }), tx("예약했어요")).then(() => setF({ ...f, text: "" }));
      }}>
        <b>{tx("새로 예약하기")}</b>
        <div className="field">{tx("무엇을")}
          <div className="chips">{PRESET.map((p) => <button type="button" key={p} className={`chip ${f.text === p ? "on" : ""}`} onClick={() => setF({ ...f, text: p })}>{p}</button>)}</div>
          <input className="input" value={f.text} maxLength={500} onChange={(e) => setF({ ...f, text: e.target.value })} placeholder={tx("직접 써도 돼요")} />
        </div>
        <div className="field">{tx("언제")}
          <div className="chips">
            {["09:00", "13:00", "18:00"].map((t) => <button type="button" key={t} className={`chip ${f.at === t ? "on" : ""}`} onClick={() => setF({ ...f, at: t })}>{t}</button>)}
            <input className="input" type="time" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} style={{ width: 140 }} aria-label={tx("시간 직접 고르기")} />
          </div>
          <div className="chips">{DAYSETS.map(([n, d]) => <button type="button" key={n} className={`chip ${!f.monthDay && f.days.join() === d.join() ? "on" : ""}`} onClick={() => setF({ ...f, days: d, monthDay: null })}>{n}</button>)}
            {([[tx("매월 1일"), 1], [tx("매월 말일"), 31]] as [string, number][]).map(([n, d]) => <button type="button" key={n} className={`chip ${f.monthDay === d ? "on" : ""}`} onClick={() => setF({ ...f, days: [0, 1, 2, 3, 4, 5, 6], monthDay: d })}>{n}</button>)}</div>
          {!f.monthDay && <div className="chips" role="group" aria-label={tx("요일 고르기")}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <button type="button" key={d} aria-pressed={f.days.includes(d)} className={`chip small ${f.days.includes(d) ? "on" : ""}`}
            onClick={() => { const days = f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort(); if (days.length) setF({ ...f, days }); }}>{DAY_NAMES[d]}</button>)}</div>}
        </div>
        <button className="btn yellow" disabled={f.text.trim().length < 2 || !f.botId}>{tx("만들기")}</button>
      </form>
    </Modal>
  );
}

// ⚙️ 내 정보 + 안전 설정 (4가지 경계선)
type Settings = { owner_profile: { name?: string; role?: string; about?: string }; daily_credit_cap: number | null; approval_kinds: string[]; max_round_trips: number; used_today: number;
  auto_offduty_minutes: number | null; task_minutes: number | null; daily_call_cap: number | null; saver_at_pct: number; calls_today: number; session_token_budget: number; custom_rules: string[] };
export function SettingsModal({ onClose, toast, start = "me" }: { onClose: () => void; toast: (m: string) => void; start?: "me" | "safety" }) {
  const [tab, setTab] = useState(start);
  const [s, setS] = useState<Settings | null>(null);
  const [me, setMe] = useState({ name: "", role: "", about: "" });
  useEffect(() => { api<Settings>("/api/settings").then((x) => { setS(x); setMe({ name: x.owner_profile.name ?? "", role: x.owner_profile.role ?? "", about: x.owner_profile.about ?? "" }); }).catch(() => {}); }, []);
  const save = async (patch: object, ok: string) => { try { await api("/api/settings", "PATCH", patch); toast(ok); setS((o) => (o ? { ...o, ...patch } : o)); } catch (e) { toast((e as Error).message); } };
  if (!s) return <Modal onClose={onClose}><p className="muted">{tx("불러오는 중…")}</p></Modal>;
  return (
    <Modal onClose={onClose}>
      <div className="tabs" style={{ padding: 0 }}>
        <button className={tab === "me" ? "on" : ""} onClick={() => setTab("me")}>{tx("내 정보")}</button>
        <button className={tab === "safety" ? "on" : ""} onClick={() => setTab("safety")}>{tx("비용·안전")}</button>
      </div>
      {tab === "me" ? (
        <form style={{ display: "grid", gap: 12 }} onSubmit={(e) => { e.preventDefault(); save({ owner_profile: me }, tx("저장했어요. 이제 팀이 대표님을 알고 일해요")); }}>
          <label className="field">{tx("이름")}<input className="input" value={me.name} maxLength={30} onChange={(e) => setMe({ ...me, name: e.target.value })} placeholder={tx("예: 데이비드")} /></label>
          <label className="field">{tx("직함")}<input className="input" value={me.role} maxLength={40} onChange={(e) => setMe({ ...me, role: e.target.value })} placeholder={tx("예: 1인 창업가")} /></label>
          <label className="field"><span className="fl">{tx("나에 대해")}<Tip>{tx("나를 소개해 주면 팀이 맥락을 알고 더 알맞게 일해요. (예: 말투, 고객, 하는 일)")}</Tip></span><textarea className="textarea" value={me.about} maxLength={500} onChange={(e) => setMe({ ...me, about: e.target.value })} placeholder={tx("예: 회의실 예약 앱을 만들고 있어요. 개발은 잘 모르니 쉬운 말로 설명해 주세요.")} /></label>
          <button className="btn yellow">{tx("저장")}</button>
          <DeleteAccount toast={toast} />
        </form>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="hrbox">
            <div className="row"><b>{tx("인사팀 비용 관리")}</b><span className="spacer" /><span className="pill">{tx("오늘 AI {0}번{1}", [s.calls_today, s.daily_call_cap ? ` / ${s.daily_call_cap}` : ""])}</span></div>
            {s.daily_call_cap ? <div className="progress"><i style={{ width: `${Math.min(100, (s.calls_today / s.daily_call_cap) * 100)}%` }} /></div> : null}
            <div className="field"><span className="fl">{tx("일이 없으면 자동 퇴근")}<Tip>{tx("쉬는 팀원만 퇴근해요. 일하는 중에는 끊기지 않아요. 퇴근한 팀원은 AI를 쓰지 않고, 일이 생기면 바로 다시 출근해요.")}</Tip></span>
              <MinutesPick value={s.auto_offduty_minutes} options={[20, 60, 240]} extra={[[null, tx("끄기")]]} min={5} onChange={(v) => save({ auto_offduty_minutes: v }, v ? tx("일이 없으면 {0} 뒤 퇴근해요", [minutesText(v)]) : tx("자동 퇴근을 껐어요"))} />
            </div>
            <div className="field"><span className="fl">{tx("하루 AI 사용 한도")}<Tip>{tx("무료 한도를 아끼고, 일이 끝없이 반복되는 것을 막아요")}</Tip></span>
              <div className="chips">{[100, 300, 1000, null].map((v) => (
                <button key={String(v)} className={`chip ${s.daily_call_cap === v ? "on" : ""}`} onClick={() => save({ daily_call_cap: v }, v ? tx("하루 {0}번까지 써요", [v]) : tx("하루 한도를 없앴어요"))}>{v ? tx("{0}번", [v]) : tx("제한 없음")}</button>
              ))}</div>
            </div>
            <div className="field"><span className="fl">{tx("알뜰 모드로 바꾸는 시점")}<Tip>{tx("한도의 이 비율을 넘으면 가벼운 모델로 일해요")}</Tip></span>
              <div className="chips">{[60, 80, 100].map((v) => (
                <button key={v} className={`chip ${s.saver_at_pct === v ? "on" : ""}`} onClick={() => save({ saver_at_pct: v }, v === 100 ? tx("알뜰 모드를 쓰지 않아요") : tx("한도의 {0}%부터 알뜰 모드", [v]))}>{v === 100 ? tx("안 씀") : `${v}%`}</button>
              ))}</div>
            </div>
          </div>
          <div className="field"><span className="fl">{tx("하루에 쓸 수 있는 코인")}<Tip>{tx("서버 키(유료)를 쓸 때만 해당 · 오늘 {0} 코인", [s.used_today.toLocaleString()])}</Tip></span>
            <div className="chips">{[null, 300, 1000, 3000].map((v) => (
              <button key={String(v)} className={`chip ${s.daily_credit_cap === v ? "on" : ""}`} onClick={() => save({ daily_credit_cap: v }, v ? tx("하루 {0} 코인까지만 쓸게요", [v.toLocaleString()]) : tx("하루 한도를 없앴어요"))}>{v ? `${v.toLocaleString()}` : tx("제한 없음")}</button>
            ))}</div>
          </div>
          <div className="field"><span className="fl">{tx("꼭 결재받을 일")}<Tip>{tx("끄면 검수만 받고 바로 실행해요")} {tx("팀원 내보내기는 항상 결재를 받아요.")}</Tip></span>
            <div className="chips">{APPROVAL_KIND_LIST.map((k) => {
              const on = s.approval_kinds.includes(k);
              return <button key={k} className={`chip ${on ? "on" : ""}`} onClick={() => save({ approval_kinds: on ? s.approval_kinds.filter((x) => x !== k) : [...s.approval_kinds, k] }, on ? tx("{0}: 결재 없이 진행", [APPROVAL_LABEL[k]]) : tx("{0}: 결재받기", [APPROVAL_LABEL[k]]))}>{APPROVAL_LABEL[k]}</button>;
            })}</div>
          </div>
          <div className="field"><span className="fl">{tx("작업 하나의 최대 시간")}<Tip>{tx("일한 시간만 세고, 넘으면 멈추고 알려 드려요. 영상 만들기처럼 오래 걸리는 플러그인도 이 시간까지 기다려요(제한 없음이면 4시간). 팀원마다 다르게 하려면 팀원 › 프로필에서 정해요.")}</Tip></span>
            <MinutesPick value={s.task_minutes} options={[60, 240, 480]} extra={[[null, tx("제한 없음")]]} min={MIN_TASK_MINUTES} onChange={(v) => save({ task_minutes: v }, v ? tx("작업 하나에 {0}까지 써요", [minutesText(v)]) : tx("작업 시간 제한을 없앴어요"))} />
          </div>
          <div className="field"><span className="fl">{tx("고치기 최대 횟수")}<Tip>{tx("검수에서 계속 떨어지면 여기서 멈춰요")}</Tip></span>
            <div className="chips">{[1, 2, 3, 5].map((n) => <button key={n} className={`chip ${s.max_round_trips === n ? "on" : ""}`} onClick={() => save({ max_round_trips: n }, tx("고치기는 {0}번까지", [n]))}>{tx("{0}번", [n])}</button>)}</div>
          </div>
          <div className="field"><span className="fl">{tx("작업 하나에 쓸 AI 양")}<Tip>{tx("많을수록 긴 일을 끝까지 하지만 무료 한도를 빨리 써요")}</Tip></span>
            <div className="chips">{BUDGETS.map((x) => <button key={x.v} className={`chip ${s.session_token_budget === x.v ? "on" : ""}`} onClick={() => save({ session_token_budget: x.v }, tx("작업 하나에 쓸 AI 양: {0}", [x.label]))}>{x.label}</button>)}</div>
          </div>
          <div className="field"><span className="fl">{tx("우리 팀만의 규칙")}<Tip>{tx("한 줄씩 적으면 모든 팀원이 일할 때마다 지켜요")}</Tip></span>
            <CustomRules value={s.custom_rules ?? []} onChange={(custom_rules) => save({ custom_rules }, tx("규칙을 저장했어요. 다음 일부터 지켜요."))} />
          </div>
          <UsageSetting toast={toast} />
          <details className="card">
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>{tx("항상 지키는 규칙")}</summary>
            <ul className="muted" style={{ marginBottom: 0 }}>
              <li>{tx("만든 팀원과 확인하는 팀원은 항상 달라요. 확인하는 쪽은 만든 과정을 모르는 새 세션에서 결과만 봐요.")}</li>
              <li>{tx("팀장은 직접 실무를 하지 않고 일을 나눠 줘요. 한 가지 결과물은 한 팀원이 맡아 충돌을 막아요.")}</li>
              <li>{tx("작업 하나에 쓸 수 있는 토큰이 정해져 있고, 회의는 발언 수가 정해져 있어요.")}</li>
              <li>{tx("다른 회사의 데이터는 볼 수도, 건드릴 수도 없어요 (DB 칸막이).")}</li>
            </ul>
          </details>
        </div>
      )}
    </Modal>
  );
}

/** 계정 지우기: 되돌릴 수 없어서 비밀번호를 한 번 더 받는다 */
function DeleteAccount({ toast }: { toast: (m: string) => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(true); // 로그인 없는 설치형에는 계정이 없다 (지우기는 프로젝트 목록에서)
  useEffect(() => { api<{ local: boolean }>("/api/me").then((m) => setLocal(m.local)).catch(() => {}); }, []);
  if (local) return null;
  return (
    <details className="card danger-zone">
      <summary>{tx("계정 지우기")}</summary>
      <p className="muted" style={{ margin: "8px 0" }}>{tx("회사, 팀, 대화, 결과물, 연결한 AI 키가 모두 지워지고 되돌릴 수 없어요. 필요한 결과물은 먼저 내려받아 주세요.")}</p>
      <div className="row">
        <input className="input" style={{ flex: 1 }} type="password" autoComplete="current-password" placeholder={tx("비밀번호 확인")} value={pw} onChange={(e) => setPw(e.target.value)} />
        <button type="button" className="btn danger" disabled={busy || !pw} onClick={async () => {
          setBusy(true);
          try { await api("/api/me", "DELETE", { password: pw }); go("/"); }
          catch (e) { toast((e as Error).message); setBusy(false); }
        }}>{tx("영구 삭제")}</button>
      </div>
    </details>
  );
}
