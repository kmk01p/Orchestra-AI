"use client";
import { tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";
import { api } from "../ui";
import { Icon } from "../Icon";
import type { StateBot } from "./types";

/**
 * 📞 전화 모드: 팀장에게 말로 지시하고, 팀장의 대답을 목소리로 듣는다.
 * - 듣기: 브라우저 음성 인식(Web Speech API, 무료). 지원하지 않거나 마이크가 막히면 글자로 입력.
 * - 말하기: 브라우저 음성 합성(speechSynthesis, 무료·기기 안에서).
 * 전화로 한 말도 대화창에 그대로 남는다 (같은 메시지 API 사용).
 */
type Msg = { id: number; author: string; content: string };
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };

const clean = (t: string) => t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();

export function CallScreen({ bot, boss, onClose }: { bot: StateBot; boss: string; onClose: () => void }) {
  const [phase, setPhase] = useState<"ring" | "ready" | "listening" | "waiting" | "speaking">("ring");
  const [caption, setCaption] = useState<{ who: "me" | "bot"; text: string } | null>(null);
  const [heard, setHeard] = useState("");
  const [typed, setTyped] = useState("");
  const [noMic, setNoMic] = useState(false);
  const [sec, setSec] = useState(0);
  const last = useRef<number | null>(null);
  const rec = useRef<Rec | null>(null);
  const queue = useRef<string[]>([]);
  const talking = useRef(false);
  const alive = useRef(true);
  const offline = bot.activity === "offline" || bot.activity === "leaving";

  // 음성: 한국어 목소리, 아바타 번호마다 목소리 높낮이를 조금씩 다르게
  const speak = (text: string) => {
    const t = clean(text);
    if (!t) return;
    queue.current.push(t);
    pump();
  };
  function pump() {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (talking.current || !queue.current.length) return;
    const t = queue.current.shift()!;
    setCaption({ who: "bot", text: t });
    if (!synth) { setPhase("ready"); return; }
    talking.current = true;
    setPhase("speaking");
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "ko-KR";
    const v = synth.getVoices().filter((x) => x.lang.startsWith("ko"));
    if (v.length) u.voice = v[bot.avatar % v.length];
    u.pitch = 0.8 + ((bot.avatar * 7) % 6) / 10;
    u.rate = 1.05;
    const done = () => { talking.current = false; if (!alive.current) return; if (queue.current.length) pump(); else setPhase("ready"); };
    u.onend = done; u.onerror = done;
    synth.speak(u);
  }

  // 대답 기다리기: 새 메시지 중 팀장(bot)의 말만 읽어 준다
  useEffect(() => {
    alive.current = true;
    let t: ReturnType<typeof setInterval>;
    (async () => {
      try {
        const r = await api<{ messages: Msg[] }>(`/api/bots/${bot.id}/messages?after=0`);
        last.current = r.messages.length ? r.messages[r.messages.length - 1].id : 0;
      } catch { last.current = 0; }
      setTimeout(() => {
        if (!alive.current) return;
        speak(offline ? tx("네, {0}님. {1}입니다. 퇴근했다가 바로 들어왔어요. 말씀하세요.", [boss, bot.name]) : tx("네, {0}님. {1}입니다. 말씀하세요.", [boss, bot.name]));
      }, 900);
      t = setInterval(async () => {
        if (last.current == null) return;
        try {
          const r = await api<{ messages: Msg[] }>(`/api/bots/${bot.id}/messages?after=${last.current}`);
          for (const m of r.messages) {
            last.current = Math.max(last.current ?? 0, m.id);
            if (m.author === "bot") speak(m.content);
          }
        } catch {}
      }, 1500);
    })();
    const clock = setInterval(() => setSec((s) => s + 1), 1000);
    return () => {
      alive.current = false;
      clearInterval(t); clearInterval(clock);
      try { window.speechSynthesis?.cancel(); } catch {}
      try { rec.current?.abort(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot.id]);

  async function send(text: string) {
    const t = text.trim();
    if (!t) return;
    setCaption({ who: "me", text: t });
    setHeard(""); setTyped("");
    setPhase("waiting");
    try { await api(`/api/bots/${bot.id}/messages`, "POST", { text: t }); }
    catch (e) { speak((e as Error).message); }
  }

  function listen() {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!R) { setNoMic(true); return; }
    try { window.speechSynthesis?.cancel(); queue.current = []; talking.current = false; } catch {}
    const r = new R();
    r.lang = "ko-KR"; r.interimResults = true; r.continuous = false;
    let final = "";
    r.onresult = (e) => {
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) final += x[0].transcript; else interim += x[0].transcript;
      }
      setHeard(final + interim);
    };
    r.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") setNoMic(true); setPhase("ready"); };
    r.onend = () => { if (final.trim()) send(final); else setPhase((p) => (p === "listening" ? "ready" : p)); };
    rec.current = r;
    setPhase("listening");
    try { r.start(); } catch { setNoMic(true); setPhase("ready"); }
  }

  const mm = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  const status = { ring: tx("연결하는 중…"), ready: tx("마이크를 누르고 말해 보세요"), listening: tx("듣고 있어요…"), waiting: tx("{0} 생각하는 중…", [josa(bot.name, "이/가")]), speaking: tx("{0} 말하는 중", [josa(bot.name, "이/가")]) }[phase];

  return (
    <div className="call" role="dialog" aria-label={tx("{0}에게 전화", [bot.name])}>
      <div className="call-top"><span>{mm}</span><span className="muted-w">{bot.title}</span></div>
      <div className={`call-face ${phase === "speaking" ? "talk" : phase === "listening" ? "hear" : ""}`}>
        <Avatar n={bot.avatar} system={bot.is_system} />
      </div>
      <h2>{bot.name}</h2>
      <p className="call-status" aria-live="polite">{status}</p>
      <div className="call-cap" aria-live="polite">
        {phase === "listening" ? <q>{heard || "…"}</q> : caption && <><small>{caption.who === "me" ? tx("나") : bot.name}</small><span>{caption.text}</span></>}
      </div>
      {noMic ? (
        <form className="call-type" onSubmit={(e) => { e.preventDefault(); send(typed); }}>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={tx("여기서는 마이크를 쓸 수 없어요. 글로 말해 주세요")} />
          <button className="btn yellow" disabled={!typed.trim()}>{tx("보내기")}</button>
        </form>
      ) : null}
      <div className="call-btns">
        {!noMic && (
          <button className={`call-mic ${phase === "listening" ? "on" : ""}`} aria-label={tx("말하기")} disabled={phase === "ring"}
            onClick={() => (phase === "listening" ? rec.current?.stop() : listen())}><Icon name="mic" size={30} /></button>
        )}
        <button className="call-end" aria-label={tx("전화 끊기")} onClick={onClose}><Icon name="phone" size={30} /></button>
      </div>
      <small className="muted-w">{tx("통화 내용은 대화창에도 그대로 남아요")}</small>
    </div>
  );
}
