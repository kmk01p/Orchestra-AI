"use client";
import { lang, tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import type { VoiceState } from "@/lib/ai/voice";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { api } from "../ui";
import { Icon } from "../Icon";
import { record, type Heard } from "./listen";
import type { StateBot } from "./types";

/**
 * 🎥 화상통화: 팀장이나 팀원과 얼굴을 보며 말로 이야기한다.
 * - 팀장: 한 말이 대화창의 말이 되고, 팀장이 일을 나눈다 (같은 메시지 API). 팀원: 하는 일을 묻고 듣는다. 새 부탁은 팀장에게 전해진다.
 * - 듣기: 브라우저 음성 인식(Web Speech API). 설치해서 쓰는 앱에는 그것이 없어서 앱 안의 음성 인식을 쓴다. 둘 다 안 되면 글로 적는다.
 * - 말하기: 기기 안의 목소리(speechSynthesis).
 * - 내 카메라는 이 화면에만 보인다. 저장하지도, AI에게 보내지도 않는다.
 */
type Msg = { id: number; author: string; content: string };
type Said = { who: "me" | "bot"; text: string };
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };

const LOCALE: Record<string, string> = { ko: "ko-KR", en: "en-US", ja: "ja-JP", zh: "zh-CN", es: "es-ES", fr: "fr-FR", de: "de-DE", pt: "pt-BR", vi: "vi-VN", id: "id-ID" };
const base = () => lang().split("-")[0];
const locale = () => (lang().includes("-") ? lang() : LOCALE[lang()] ?? lang());
const clean = (t: string) => t.replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/\[[^\]]*\]/g, "").replace(/[*_#`|>]+/g, " ").replace(/\s+/g, " ").trim();
const browserEar = () => { const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
const mb = (n: number) => `${Math.round(n / 1e6)}MB`;

export function CallScreen({ bot, boss, onClose }: { bot: StateBot; boss: string; onClose: () => void }) {
  const lead = bot.role === "lead";
  const [phase, setPhase] = useState<"ring" | "ready" | "listening" | "hearing" | "waiting" | "speaking">("ring");
  const [caption, setCaption] = useState<Said | null>(null);
  const [heard, setHeard] = useState(""), [typed, setTyped] = useState(""), [level, setLevel] = useState(0), [sec, setSec] = useState(0);
  const [typing, setTyping] = useState(false), [why, setWhy] = useState("");
  const [cam, setCam] = useState<MediaStream | null>(null), [camNote, setCamNote] = useState("");
  const [ear, setEar] = useState<{ available: boolean; state: VoiceState | null } | null>(null);
  const last = useRef<number | null>(null), rec = useRef<Rec | null>(null), rec2 = useRef<Heard | null>(null), mic = useRef<MediaStream | null>(null);
  const queue = useRef<string[]>([]), talking = useRef(false), alive = useRef(true), said = useRef<Said[]>([]), camRef = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null), hands = useRef(false), hearNow = useRef<() => void>(() => {});
  const offline = bot.activity === "offline" || bot.activity === "leaving";

  // ───── 말하기: 이 언어의 목소리로, 사람마다 높낮이를 조금씩 다르게 ─────
  const pump = useCallback(() => {
    const synth = window.speechSynthesis as SpeechSynthesis | undefined;
    if (talking.current || !queue.current.length) return;
    const t = queue.current.shift()!;
    setCaption({ who: "bot", text: t });
    // 다 말하면 이어서 듣는다 (마이크를 한 번 켠 뒤부터)
    const rest = () => { if (!alive.current) return; if (queue.current.length) pump(); else { setPhase("ready"); if (hands.current) setTimeout(() => alive.current && !talking.current && hearNow.current(), 250); } };
    if (!synth) { rest(); return; }
    talking.current = true;
    setPhase("speaking");
    const u = new SpeechSynthesisUtterance(t), v = synth.getVoices().filter((x) => x.lang.split(/[-_]/)[0] === base());
    u.lang = locale();
    if (v.length) u.voice = v[Math.abs(bot.avatar) % v.length];
    u.pitch = 0.8 + ((Math.abs(bot.avatar) * 7) % 6) / 10; u.rate = 1.05;
    // 목소리가 없는 컴퓨터에서는 끝났다는 신호가 오지 않을 때가 있어서, 읽을 만큼 기다린 뒤 넘어간다
    let over = false; const done = () => { if (over) return; over = true; clearTimeout(guard); talking.current = false; rest(); };
    const guard = setTimeout(() => { synth.cancel(); done(); }, v.length ? 4000 + t.length * 260 : 1200 + t.length * 70);
    u.onend = done; u.onerror = () => { if (v.length) done(); }; // 목소리가 없으면 글을 읽을 시간을 준다
    synth.speak(u);
  }, [bot.avatar]);
  const speak = useCallback((text: string) => { const t = clean(text); if (t) { said.current.push({ who: "bot", text: t }); queue.current.push(t); pump(); } }, [pump]);

  useEffect(() => {
    alive.current = true;
    let poll: ReturnType<typeof setInterval> | undefined;
    const hello = setTimeout(() => speak(offline ? tx("네, {0}님. {1}입니다. 퇴근했다가 바로 들어왔어요. 말씀하세요.", [boss, bot.name]) : tx("네, {0}님. {1}입니다. 말씀하세요.", [boss, bot.name])), 900);
    api<{ available: boolean; state: VoiceState | null }>("/api/voice").then((r) => alive.current && setEar(r)).catch(() => alive.current && setEar({ available: false, state: null }));
    // 팀장의 답은 대화창에 새로 올라온 말을 읽어 준다
    if (lead) (async () => {
      last.current = await api<{ messages: Msg[] }>(`/api/bots/${bot.id}/messages?after=0`).then((r) => r.messages.at(-1)?.id ?? 0, () => 0);
      if (!alive.current) return;
      let busy = false;
      poll = setInterval(async () => {
        if (busy) return;
        busy = true;
        try { for (const m of (await api<{ messages: Msg[] }>(`/api/bots/${bot.id}/messages?after=${last.current}`)).messages) { last.current = Math.max(last.current ?? 0, m.id); if (m.author === "bot") speak(m.content); } } catch { /* 다음에 다시 */ }
        busy = false;
      }, 1500);
    })();
    const clock = setInterval(() => setSec((s) => s + 1), 1000);
    return () => {
      alive.current = false; hands.current = false;
      clearTimeout(hello); clearInterval(poll); clearInterval(clock);
      try { window.speechSynthesis?.cancel(); } catch { /* 없음 */ }
      try { rec.current?.abort(); } catch { /* 없음 */ }
      rec2.current?.cancel();
      for (const s of [mic.current, camRef.current]) s?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot.id]);
  // 앱 안의 음성 인식을 받는 동안 얼마나 받았는지
  const loading = !!ear?.state?.loading;
  useEffect(() => { if (!loading) return; const t = setInterval(() => api<{ available: boolean; state: VoiceState | null }>("/api/voice").then(setEar).catch(() => {}), 1000); return () => clearInterval(t); }, [loading]);
  useEffect(() => { if (video.current) video.current.srcObject = cam; }, [cam]);

  async function send(text: string) {
    const t = text.trim();
    if (!t) return;
    setCaption({ who: "me", text: t }); setHeard(""); setTyped(""); setWhy(""); setPhase("waiting");
    const before = said.current.slice(-10);
    said.current.push({ who: "me", text: t });
    try {
      if (lead) await api(`/api/bots/${bot.id}/messages`, "POST", { text: t });
      else { const r = await api<{ say: string }>(`/api/bots/${bot.id}/call`, "POST", { text: t, said: before }); if (alive.current) speak(r.say); }
    } catch (e) { if (alive.current) { setWhy((e as Error).message); setPhase("ready"); } }
  }
  const noMic = (m: string) => { hands.current = false; setWhy(m); setTyping(true); setPhase("ready"); };

  async function listen() {
    try { window.speechSynthesis?.cancel(); } catch { /* 없음 */ }
    queue.current = []; talking.current = false;
    hands.current = true; setWhy(""); setHeard("");
    if (ear?.available) return listenHere();
    const R = browserEar();
    if (!R) return noMic(tx("이 브라우저는 말을 알아듣지 못해요. 글로 적어 주세요."));
    const r = new R();
    r.lang = locale(); r.interimResults = true; r.continuous = false;
    let final = "", failed = false;
    r.onresult = (e) => { let now = ""; final = ""; for (let i = 0; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) final += x[0].transcript; else now += x[0].transcript; } setHeard(final + now); };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      failed = e.error !== "no-speech";
      if (e.error === "no-speech") { hands.current = false; return; }
      noMic(e.error === "network" ? tx("음성 인식에 연결하지 못했어요. 글로 적어 주세요.") : tx("마이크를 쓸 수 없어요. 마이크를 허락했는지 확인하거나 글로 적어 주세요."));
    };
    r.onend = () => { if (!alive.current || failed) return; if (final.trim()) send(final); else setPhase((p) => (p === "listening" ? "ready" : p)); };
    rec.current = r; setPhase("listening");
    try { r.start(); } catch { noMic(tx("마이크를 쓸 수 없어요. 마이크를 허락했는지 확인하거나 글로 적어 주세요.")); }
  }
  async function listenHere() {
    if (!ear?.state?.ready) { hands.current = false; return; }
    try { mic.current ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return noMic(tx("마이크를 쓸 수 없어요. 마이크를 허락했는지 확인하거나 글로 적어 주세요.")); }
    if (!alive.current) { mic.current?.getTracks().forEach((t) => t.stop()); return; }
    setPhase("listening");
    const h = (rec2.current = record(mic.current, setLevel)), pcm = await h.done;
    if (!alive.current || rec2.current !== h) return;
    if (!pcm) { hands.current = false; setPhase("ready"); return; }
    setPhase("hearing");
    try {
      const r = await fetch(`/api/voice?lang=${base()}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: pcm });
      const j = await r.json().catch(() => ({})) as { text?: string; error?: string };
      if (!alive.current) return;
      if (!r.ok) throw new Error(j.error);
      if (j.text) send(j.text); else { hands.current = false; setWhy(tx("잘 못 들었어요. 한 번 더 말해 주세요.")); setPhase("ready"); }
    } catch (e) { hands.current = false; setWhy((e as Error).message || tx("말을 알아듣지 못했어요. 다시 말하거나 글로 적어 주세요.")); setPhase("ready"); }
  }
  useEffect(() => { hearNow.current = listen; });
  function micButton() {
    if (phase !== "listening") return listen();
    hands.current = false; rec.current?.stop(); rec2.current?.stop();
  }
  async function camera() {
    setCamNote("");
    if (cam) { cam.getTracks().forEach((t) => t.stop()); camRef.current = null; setCam(null); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } });
      if (!alive.current) { s.getTracks().forEach((t) => t.stop()); return; }
      camRef.current = s; setCam(s);
    } catch { setCamNote(tx("카메라를 켜지 못했어요. 카메라를 허락했는지, 다른 프로그램이 쓰고 있는지 확인해 주세요.")); }
  }

  const mm = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  const need = !!ear?.available && !ear.state?.ready;
  const status = { ring: tx("연결하는 중…"), ready: need ? tx("글로 말하거나, 음성 인식을 받아 말로 해 보세요") : tx("마이크를 누르고 말해 보세요"), listening: tx("듣고 있어요…"), hearing: tx("알아듣는 중…"), waiting: tx("{0} 생각하는 중…", [josa(bot.name, "이/가")]), speaking: tx("{0} 말하는 중", [josa(bot.name, "이/가")]) }[phase];
  const text = typing || need;

  return (
    <div className="call" role="dialog" aria-label={tx("{0}과(와) 화상통화", [bot.name])}>
      <div className="call-top"><span className="call-live"><i />{mm}</span><span className="muted-w">{bot.title}</span></div>
      <div className={`call-stage ${phase === "speaking" ? "talk" : phase === "listening" ? "hear" : ""}`}>
        <span className="call-room" aria-hidden="true"><i /><i /><i /></span>
        <div className="call-bot"><Avatar n={bot.avatar} system={bot.is_system} talk={phase === "speaking"} /></div>
        <span className="call-name"><b>{bot.name}</b><small aria-live="polite">{status}</small></span>
        <div className={`call-me ${cam ? "on" : ""}`}>
          {cam ? <video ref={video} autoPlay playsInline muted aria-label={tx("내 카메라 화면")} /> : <span><Icon name="user" size={26} />{tx("나")}</span>}
        </div>
      </div>
      <div className="call-cap" aria-live="polite">
        {phase === "listening" ? (heard ? <q>{heard}</q> : <span className="call-wave" style={{ ["--v" as string]: level }}><i /><i /><i /><i /><i /></span>) : caption && <><small>{caption.who === "me" ? tx("나") : bot.name}</small><span>{caption.text}</span></>}
      </div>
      {(why || camNote) && <p className="call-note" role="alert">{why || camNote}</p>}
      {need && (ear!.state!.loading ? (
        <div className="call-ear"><b>{tx("음성 인식 받는 중 {0}%", [Math.floor((ear!.state!.got / ear!.state!.size) * 100)])}</b><progress max={ear!.state!.size} value={ear!.state!.got} aria-label={tx("받은 양")} /></div>
      ) : (
        <div className="call-ear"><span>{ear!.state!.error ? tx("음성 인식을 받지 못했어요. 인터넷과 저장 공간을 확인하고 다시 눌러 주세요.") : tx("처음 한 번만 받으면, 내 목소리가 컴퓨터 밖으로 나가지 않고 이 안에서만 글로 바뀌어요.")}</span>
          <button className="btn small" onClick={() => api<{ state: VoiceState }>("/api/voice", "POST", { op: "start" }).then((r) => setEar({ available: true, state: r.state })).catch((e) => setWhy((e as Error).message))}><Icon name="download" size={15} />{tx("음성 인식 받기 ({0})", [mb(ear!.state!.size)])}</button></div>
      ))}
      {text && (
        <form className="call-type" onSubmit={(e) => { e.preventDefault(); hands.current = false; send(typed); }}>
          <input className="input" value={typed} maxLength={4000} onChange={(e) => setTyped(e.target.value)} placeholder={tx("글로 말하기")} aria-label={tx("글로 말하기")} />
          <button className="btn yellow" disabled={!typed.trim() || phase === "waiting" || phase === "ring"}>{tx("보내기")}</button>
        </form>
      )}
      <div className="call-btns">
        {!need && <button className={`call-mic ${phase === "listening" ? "on" : ""}`} aria-label={phase === "listening" ? tx("말하기 끝") : tx("말하기")} disabled={phase === "ring" || phase === "waiting" || phase === "hearing" || !ear} onClick={micButton}><Icon name="mic" size={26} /></button>}
        <button className={`call-mic ${cam ? "on" : ""}`} aria-label={cam ? tx("카메라 끄기") : tx("카메라 켜기")} aria-pressed={!!cam} onClick={camera}><Icon name={cam ? "video" : "videooff"} size={26} /></button>
        {!need && <button className={`call-mic ${typing ? "on" : ""}`} aria-label={tx("글로 말하기")} aria-pressed={typing} onClick={() => setTyping(!typing)}><Icon name="chat" size={25} /></button>}
        <button className="call-end" aria-label={tx("전화 끊기")} onClick={onClose}><Icon name="phone" size={26} /></button>
      </div>
      <small className="muted-w call-foot">{lead ? tx("통화 내용은 대화창에도 그대로 남아요") : tx("새로 부탁한 일은 팀장에게 전해져요")} · {tx("내 카메라 화면은 나만 보여요. 저장하지도 보내지도 않아요")}</small>
    </div>
  );
}
