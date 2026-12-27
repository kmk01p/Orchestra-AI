"use client";
import { tx } from "@/lib/i18n";
import type { LocalSpecs, LocalState } from "@/lib/ai/local";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, Modal, CloseX, Tip } from "./ui";
import { Icon } from "./Icon";

/**
 * 💻 내 컴퓨터에서 도는 AI: 컴퓨터를 살펴보고 맞는 모델을 추천 → 버튼으로 받기 → 저절로 연결
 * 설치해서 쓰는 앱에서만 보인다 (웹 서버판에서는 아무것도 그리지 않는다)
 */
type Info = { available: boolean; state?: LocalState | null; specs?: LocalSpecs | null };
const gb = (n: number) => { const g = n / 1e9; return `${g >= 10 ? Math.round(g) : g.toFixed(1)}GB`; };
const ram = (n: number) => `${Math.round(n / 2 ** 30)}GB`;

export function useLocalAI() {
  const [info, setInfo] = useState<Info | null>(null);
  const load = useCallback((specs = false) => api<Info>(`/api/local-ai${specs ? "?specs=1" : ""}`).then((r) => setInfo((o) => ({ ...r, specs: r.specs ?? o?.specs }))).catch(() => setInfo((o) => o ?? { available: false })), []);
  return { info, load, setInfo };
}

export function LocalAI({ toast, onChanged }: { toast: (m: string) => void; onChanged: () => void }) {
  const { info, load, setInfo } = useLocalAI();
  const [size, setSize] = useState<string | null>(null);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [checked, setChecked] = useState(false);
  const st = info?.state, phase = st?.phase ?? "idle", moving = ["downloading", "checking", "trying"].includes(phase), has = !!st?.model && st.enabled;
  useEffect(() => { load().then(() => load(true)).then(() => setChecked(true)); }, [load]);
  useEffect(() => { if (!moving) return; const x = setInterval(() => load(), 1000); return () => clearInterval(x); }, [moving, load]);
  // 받기가 끝나 쓸 수 있게 되면(또는 지우면) 연결 개수를 새로 센다
  const was = useRef<string | null>(null), tell = useRef(onChanged);
  useEffect(() => { tell.current = onChanged; });
  useEffect(() => { if (!st) return; const now = `${has}${st.model?.id}`; if (was.current !== null && was.current !== now) tell.current(); was.current = now; }, [has, st]);
  if (!info?.available || !st) return null;

  const act = async (op: string, more: Record<string, unknown> = {}, done?: string) => {
    setBusy(true);
    try { const r = await api<{ state?: LocalState }>("/api/local-ai", "POST", { op, ...more }); if (r.state) setInfo((o) => (o ? { ...o, state: r.state } : o)); if (done) toast(done); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); setSure(false); load(op === "remove" || op === "cancel"); }
  };
  const s = info.specs, pick = s?.list.find((m) => m.id === s.pick), w = st.want;
  const why = !s ? "" : { apple: tx("애플 칩의 그래픽으로 빠르게 돌고, 다른 프로그램을 같이 써도 될 만큼 메모리가 남아요."), gpu: tx("그래픽카드로 빠르게 돌릴 수 있는 것 중 가장 똑똑해요."), cpu: tx("그래픽카드 없이도 답답하지 않게 도는 크기예요."),
    smaller: tx("더 큰 모델도 돌릴 수 있지만 저장 공간이 모자라서, 들어가는 것 중 가장 똑똑한 것을 골랐어요."), disk: "", memory: "" }[s.why];
  const left = w && w.rate > 0 ? (w.size - w.got) / w.rate : null;
  const err = st.error && { net: tx("인터넷이 끊겨서 멈췄어요. [이어받기]를 누르면 받던 곳부터 계속해요."), disk: tx("저장 공간이 모자라서 멈췄어요. 자리를 비우고 [이어받기]를 눌러 주세요."), broken: tx("받은 파일이 온전하지 않아서 지웠어요. [이어받기]를 누르면 처음부터 다시 받아요."),
    engine: tx("받기는 끝났는데 이 컴퓨터에서 돌아가지 않아서 파일을 지웠어요. 더 작은 모델을 받아 보세요.") }[st.error];
  // 지금 쓰는 모델과 같은 모델인데 더 정밀한 판이 이 컴퓨터에 맞으면 알려 준다
  const mine = s?.list.find((m) => m.id === st.model?.id), finer = mine && pick && pick.base === mine.base && pick.bits > mine.bits && pick.disk ? pick : null;
  const get = (id: string, size: number, big = false) => <button className={big ? "btn yellow big" : "btn small ghost"} disabled={busy || moving} onClick={() => { setOpen(false); setSize(null); act("start", { model: id }); }}><Icon name="download" size={big ? 18 : 15} />{tx("받기 ({0})", [gb(size)])}</button>;

  return (
    <section className="card localai" aria-label={tx("내 컴퓨터에서 도는 AI")}>
      <div className="row"><span className="fic"><Icon name="screen" size={20} /></span><b style={{ fontSize: 17 }}>{tx("내 컴퓨터에서 도는 AI")}</b><span className="pill ok">{tx("무료 · 키 필요 없음")}</span></div>
      <p className="muted fl">{tx("인터넷 없이, 내 컴퓨터 안에서만 돌아요")}<Tip>{tx("인터넷 없이도 도는 AI를 앱 안에 넣어 둬요. 이 AI가 맡은 일은 컴퓨터 밖으로 나가지 않아요. 짧은 글, 정리, 대화에 좋고, 다른 AI가 무료 한도에 걸리면 대신 이어서 일해요.")} {tx("쇼핑몰 만들기처럼 큰 일은 제미나이나 Groq 같은 무료 AI를 함께 연결하면 훨씬 잘해요.")}</Tip></p>
      {s && <p className="localspec"><Icon name="check" size={15} />{tx("이 컴퓨터: {0} · 메모리 {1} · 남은 공간 {2}", [[s.spec.chip, s.spec.gpu && s.spec.gpu !== "metal" && !s.spec.shared ? s.spec.gpuName : ""].filter(Boolean).join(" + ") || s.spec.arch, ram(s.spec.ram), gb(s.spec.disk)])}</p>}
      {err && <div className="notice" role="alert">{err}</div>}

      {w && phase !== "idle" ? (
        <div className="localget">
          <b>{phase === "checking" ? tx("{0} 파일이 온전한지 확인하는 중…", [w.name]) : phase === "trying" ? tx("{0}, 시험 삼아 돌려 보는 중…", [w.name]) : phase === "paused" ? tx("{0} 받기를 멈췄어요", [w.name]) : tx("{0} 받는 중", [w.name])}</b>
          <progress max={w.size} value={phase === "checking" || phase === "trying" ? undefined : w.got} aria-label={tx("받은 양")} />
          {(phase === "downloading" || phase === "paused") && <small className="muted">{Math.floor((w.got / w.size) * 100)}% · {gb(w.got)} / {gb(w.size)}{phase === "downloading" && left !== null && ` · ${left < 60 ? tx("1분 안에 끝나요") : left < 5400 ? tx("약 {0}분 남음", [Math.ceil(left / 60)]) : tx("약 {0}시간 남음", [Math.round(left / 3600)])}`}</small>}
          {phase === "downloading" && <small className="muted">{tx("다른 화면으로 가도 계속 받아요. 앱을 끄면 다음에 켤 때 이어서 받아요.")}</small>}
          <div className="row">
            {phase === "downloading" && <button className="btn small ghost" disabled={busy} onClick={() => act("pause")}>{tx("잠깐 멈추기")}</button>}
            {phase === "paused" && <button className="btn small yellow" disabled={busy} onClick={() => act("start", { model: w.id })}>{tx("이어받기")}</button>}
            {phase !== "trying" && <button className="btn small plain" disabled={busy} onClick={() => act("cancel", {}, tx("받기를 그만두고 받던 파일을 지웠어요"))}>{tx("그만두기")}</button>}
          </div>
        </div>
      ) : st.model ? (
        <div className="localget">
          <b><span className={`stat ${st.enabled ? "ok" : ""}`} /> {st.enabled ? tx("{0} 준비됐어요", [st.model.name]) : tx("{0} 꺼 둠", [st.model.name])}</b>
          <small className="muted">{[gb(st.model.size), st.speed ? tx("빠르기: 1초에 약 {0}글자", [Math.max(1, Math.round(st.speed * 1.4))]) : "", st.speed && st.speed < 15 ? tx("조금 느려서, 다른 AI가 막혔을 때만 나서요") : ""].filter(Boolean).join(" · ")}</small>
          {finer && <div className="notice row" style={{ gap: 10 }}><span>{tx("같은 모델의 더 정밀한 판(Q{0})도 이 컴퓨터에서 잘 돌아가요.", [finer.bits])}<Tip>{tx("정밀도가 높으면 원래 모델에 더 가깝게 답해요. 대신 파일이 크고 조금 느려요. 새 판이 잘 도는 것을 확인한 뒤에 쓰던 파일을 지워요.")}</Tip></span>{get(finer.id, finer.size)}</div>}
          <div className="row">
            {st.enabled && <button className="btn small ghost" disabled={busy} onClick={() => act("try", {}, tx("내 컴퓨터 AI가 잘 답했어요"))}>{busy ? tx("확인하는 중…") : tx("되는지 확인")}</button>}
            <button className="btn small ghost" disabled={busy} onClick={() => act("enable", { on: !st.enabled }, st.enabled ? tx("잠시 껐어요") : tx("다시 켰어요"))}>{st.enabled ? tx("끄기") : tx("켜기")}</button>
            <button className="btn small ghost" onClick={() => setOpen(!open)}>{tx("다른 모델로 바꾸기")}</button>
            <button className="btn small plain" disabled={busy} onClick={() => { if (sure) act("remove", {}, tx("모델을 지우고 저장 공간을 비웠어요")); else { setSure(true); setTimeout(() => setSure(false), 3000); } }}>{sure ? tx("정말 지울까요? 한 번 더") : tx("지우기")}</button>
          </div>
        </div>
      ) : !s ? <p className="muted">{checked ? tx("컴퓨터 사양을 읽지 못했어요. 앱을 껐다 켜 주세요.") : tx("이 컴퓨터에 맞는 AI를 찾는 중…")}</p> : pick ? (
        <div className="localget">
          <b className="fl">{tx("추천: {0}", [pick.name])}<span className="pill">{tx("정밀도 Q{0}", [pick.bits])}</span><Tip>{tx("숫자가 클수록 원래 모델에 가깝게 답해요. 대신 파일이 크고 조금 느려요. 이 컴퓨터의 메모리에 여유 있게 들어가는 가장 높은 것을 골랐어요.")}</Tip></b>
          <small className="muted">{why}</small>
          <div className="row">{get(pick.id, pick.size, true)}<button className="btn plain small" aria-expanded={open} onClick={() => setOpen(!open)}>{tx("다른 크기 고르기")}</button></div>
        </div>
      ) : <div className="notice">{s.why === "disk" ? tx("저장 공간이 모자라요. {0} 넘게 비운 뒤 다시 열어 주세요.", [gb(s.list[0].size + 2.2e9)]) : tx("이 컴퓨터는 메모리가 적어서 AI를 직접 돌리기 어려워요. 아래에서 무료 AI를 연결해 주세요.")}</div>}

      {open && !moving && s && (
        <div className="locallist">
          {[...new Set(s.list.map((m) => m.base))].map((base) => {
            // 모델마다 한 줄. 정밀도는 단추로 고른다: 처음에는 추천하는 것, 아니면 이 컴퓨터에서 잘 도는 것 중 가장 높은 것
            const all = s.list.filter((m) => m.base === base), m = all.find((x) => x.id === size) ?? all.find((x) => x.id === s.pick) ?? all.filter((x) => x.level === "good" && x.disk).at(-1) ?? all[0];
            return (
              <div key={base}>
                <span><b>{m.name}</b>{m.id === s.pick && <span className="pill acc">{tx("추천")}</span>}<small className="muted">{m.level === "no" ? tx("메모리가 모자라요") : !m.disk ? tx("저장 공간이 모자라요") : m.level === "slow" ? tx("돌아가지만 많이 느려요") : base === "qwen3.5-2b" ? tx("아주 가볍지만 한국어 실수가 잦아요") : tx("잘 돌아가요")}</small>
                  <span className="chips bits" role="group" aria-label={tx("{0} 정밀도", [m.name])}>{all.map((x) => <button key={x.id} type="button" className={`chip ${x.id === m.id ? "on" : ""}`} aria-pressed={x.id === m.id} onClick={() => setSize(x.id)}>Q{x.bits}</button>)}</span></span>
                {st.model?.id === m.id ? <span className="pill ok">{tx("쓰는 중")}</span> : m.level === "no" || !m.disk ? null : get(m.id, m.size)}
              </div>
            );
          })}
          <small className="muted">{tx("모델이 클수록 똑똑하고, 정밀도(Q)가 높을수록 원래 모델에 가깝게 답해요. 둘 다 클수록 느리고 자리를 많이 차지해요. 새 모델이 잘 도는 것을 확인하면 쓰던 모델은 지워요. 모두 무료로 공개된 모델(Apache-2.0)이고, Hugging Face에서 받아요.")}</small>
        </div>
      )}
    </section>
  );
}

/** 이미 프로젝트를 쓰던 사람에게 한 번만 알려 준다 */
export function LocalAIBanner() {
  const { info, load } = useLocalAI();
  const [gone, setGone] = useState(true), [show, setShow] = useState(false), [note, setNote] = useState("");
  useEffect(() => { try { if (localStorage.getItem("orchestra.localai") === "1") return; } catch {} setGone(false); load(); }, [load]);
  const hide = () => { try { localStorage.setItem("orchestra.localai", "1"); } catch {} setGone(true); };
  if (show) return (
    <Modal onClose={() => { setShow(false); load(); }}>
      <div className="row"><h2 style={{ margin: 0 }}>{tx("AI 연결")}</h2><span className="spacer" /><CloseX onClose={() => { setShow(false); load(); }} /></div>
      <LocalAI toast={setNote} onChanged={() => {}} />
      {note && <div className="notice">{note}</div>}
    </Modal>
  );
  if (gone || !info?.available || info.state?.model) return null;
  const w = info.state?.want;
  return (
    <div className="notice localbanner">
      <Icon name="screen" size={20} /><span><b>{w ? tx("{0} 받기 {1}%", [w.name, Math.floor((w.got / w.size) * 100)]) : tx("이제 AI를 내 컴퓨터에 넣어 둘 수 있어요")}</b><small className="muted">{tx("이 컴퓨터에 맞는 무료 AI를 골라 드려요. 키도 가입도 필요 없어요.")}</small></span>
      <button className="btn small yellow" onClick={() => setShow(true)}>{tx("살펴보기")}</button>
      <button className="btn small plain" onClick={hide}>{tx("닫기")}</button>
    </div>
  );
}
