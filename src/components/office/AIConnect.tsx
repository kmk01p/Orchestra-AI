"use client";
import { trDeep, tx } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { api, Drawer } from "../ui";
import { Icon } from "../Icon";

/**
 * 🤖 AI 연결 — 돈 안 드는 '무료 API 키'로 내 팀을 진짜 AI로 일하게 하기
 * 초등학생도 따라 할 수 있게: 회사 하나 고르기 → [키 받으러 가기] → 복사 → 붙여 넣기 → [연결하기]
 */
type Conn = { id: string; provider: string; name: string; key_hint: string; models: Record<string, string[]>; enabled: boolean; free: boolean;
  last_error: string | null; last_ok_at: string | null; base_url: string | null };
type Pv = "gemini" | "groq" | "openrouter" | "custom" | "anthropic";

const GUIDE: { id: Pv; emoji: string; name: string; tag: string; url: string; steps: string[]; ph: string }[] = trDeep([
  { id: "gemini", emoji: "G", name: "Gemini", tag: "추천 · 구글 계정만 있으면 1분, 무료", url: "https://aistudio.google.com/apikey",
    steps: ["[키 받으러 가기]를 눌러 구글 계정으로 로그인해요", "‘Create API key(API 키 만들기)’ 버튼을 눌러요", "만들어진 키 옆의 복사 버튼을 누르고, 여기로 돌아와 붙여 넣어요"], ph: "AQ. 또는 AIza로 시작하는 키" },
  { id: "groq", emoji: "Gq", name: "Groq", tag: "아주 빠른 응답 · 무료", url: "https://console.groq.com/keys",
    steps: ["[키 받으러 가기]를 눌러 구글이나 이메일로 가입해요", "‘Create API Key’를 누르고 이름은 아무거나 (예: orchestra)", "나온 키를 바로 복사해요 (한 번만 보여 줘요!)"], ph: "gsk_로 시작하는 키" },
  { id: "openrouter", emoji: "OR", name: "OpenRouter", tag: "여러 무료 모델을 한 키로", url: "https://openrouter.ai/keys",
    steps: ["[키 받으러 가기]를 눌러 가입해요", "‘Create Key’를 누르고 이름은 아무거나", "키를 복사해 붙여 넣어요. 결제 없이도 이름 끝이 :free 인 모델은 무료예요"], ph: "sk-or-로 시작하는 키" },
  { id: "custom", emoji: "{}", name: "직접 입력", tag: "Ollama·LM Studio 등 OpenAI 호환 주소", url: "",
    steps: ["OpenAI 호환 주소(…/v1)를 적어요. 예: http://localhost:11434/v1", "키가 없으면 비워 두세요", "쓸 모델 이름을 적어요 (예: qwen3:8b)"], ph: "키 (없으면 비워 두기)" },
  { id: "anthropic", emoji: "C", name: "Claude", tag: "유료 · 내 Anthropic 키가 있다면", url: "https://console.anthropic.com/settings/keys",
    steps: ["[키 받으러 가기]에서 키를 만들어요 (요금은 내 계정에 청구돼요)", "키를 복사해 붙여 넣어요"], ph: "sk-ant-로 시작하는 키" },
]);

export function AIConnect({ onClose, toast, onChanged }: { onClose: () => void; toast: (m: string) => void; onChanged: () => void }) {
  return <Drawer title={tx("AI 연결")} onClose={onClose}><AIConnectPanel toast={toast} onChanged={onChanged} /></Drawer>;
}

/** 오피스 서랍과 처음 시작 화면(가입 직후)에서 같이 쓰는 본문 */
export function AIConnectPanel({ toast, onChanged, compact }: { toast: (m: string) => void; onChanged: (n: number) => void; compact?: boolean }) {
  const [list, setList] = useState<Conn[] | null>(null);
  const [serverKey, setServerKey] = useState(false);
  const [pick, setPick] = useState<Pv | null>(null);
  const [f, setF] = useState({ key: "", base_url: "", model: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => api<{ connections: Conn[]; server_key: boolean }>("/api/ai").then((r) => { setList(r.connections); setServerKey(r.server_key); onChanged(r.connections.filter((c) => c.enabled).length); }).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const g = GUIDE.find((x) => x.id === pick);
  const [testing, setTesting] = useState<string | null>(null);
  async function test(c: Conn) {
    setTesting(c.id);
    try { const r = await api<{ model: string }>(`/api/ai/${c.id}`, "POST"); toast(tx("{0} 잘 돼요. ({1})", [c.name, r.model])); }
    catch (e) { toast((e as Error).message); }
    finally { setTesting(null); load(); }
  }

  async function connect() {
    if (!g) return;
    setBusy(true); setErr("");
    try {
      const r = await api<{ note?: string }>("/api/ai", "POST", { provider: g.id, key: f.key.trim(), ...(g.id === "custom" ? { base_url: f.base_url.trim(), model: f.model.trim() || undefined } : {}) });
      toast(r.note ?? tx("{0} 연결 완료! 이제 팀장들이 진짜 AI로 일해요.", [g.name]));
      setPick(null); setF({ key: "", base_url: "", model: "" });
      load();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  const act = async (fn: () => Promise<unknown>, m: string) => { try { await fn(); toast(m); load(); } catch (e) { toast((e as Error).message); } };
  const connected = (id: string) => list?.find((c) => c.provider === id);

  return (
    <div className="aipanel">
      {!compact && <div className="aiwhy">
        <p><Icon name="spark" size={18} /><span><b>{tx("무료로 쓰는 AI.")}</b>{" "}{tx("AI 회사들이 개발자에게 무료로 주는 API 키를 붙여 넣으면 팀이 그 AI로 일해요. 오케스트라도, 여러분도 돈을 내지 않아요.")}</span></p>
        <ul>
          <li><Icon name="layers" size={16} />{tx("두 곳 이상 연결하면 한 곳이 무료 한도에 걸려도 다른 곳이 이어서 일해요.")}</li>
          <li><Icon name="bolt" size={16} />{tx("일이 너무 크면 작은 조각으로 나눠, 무료 AI들이 번갈아 이어서 해요. 그래서 계속 0원이에요.")}</li>
          <li><Icon name="key" size={16} />{tx("키는 암호화해서 보관하고, 끝 4자리만 보여요.")}</li>
        </ul>
      </div>}

      {list && list.length > 0 && (
        <div className="grid" style={{ gap: 8 }}>
          <b>{tx("연결된 AI (위에서부터 먼저 써요)")}</b>
          {list.map((c, i) => (
            <div key={c.id} className={`aiconn ${c.enabled ? "" : "off"}`}>
              <div style={{ display: "grid", gap: 2, minWidth: 0 }}>
                <b className="row" style={{ gap: 8 }}><span className={`stat ${c.last_error ? "bad" : c.enabled ? "ok" : ""}`} />{i + 1}. {c.name} <small className="muted">{c.key_hint}</small></b>
                <small className="muted">{tx("어려운 일: {0} · 보통: {1} · 쉬운 일: {2}", [c.models.reasoning?.[0] ?? "-", c.models.coding?.[0] ?? "-", c.models.light?.[0] ?? "-"])}</small>
                {c.last_error && <small className="warn-t">{tx("최근 문제: {0}", [c.last_error.slice(0, 120)])}</small>}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn small ghost" disabled={!!testing} onClick={() => test(c)}>{testing === c.id ? tx("확인하는 중…") : tx("되는지 확인")}</button>
                {i > 0 && <button className="btn ghost small" onClick={() => act(() => api(`/api/ai/${c.id}`, "PATCH", { first: true }), tx("맨 먼저 쓰도록 바꿨어요"))}>{tx("먼저 쓰기")}</button>}
                <button className="btn ghost small" onClick={() => act(() => api(`/api/ai/${c.id}`, "PATCH", { enabled: !c.enabled }), c.enabled ? tx("잠시 껐어요") : tx("다시 켰어요"))}>{c.enabled ? tx("끄기") : tx("켜기")}</button>
                <button className="btn plain small" onClick={() => act(() => api(`/api/ai/${c.id}`, "DELETE"), tx("연결을 끊고 키를 지웠어요"))}>{tx("끊기")}</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {list && list.length === 0 && serverKey && <p className="muted" style={{ margin: 0 }}>{tx("지금은 서버에 넣어 둔 클로드 키로 일하고 있어요(코인 차감). 무료 AI를 연결하면 코인 없이 일해요.")}</p>}
      {list && list.length === 0 && !serverKey && <div className="notice">{tx("지금은")}{" "}<b>{tx("체험 모드")}</b>{tx("예요. 미리 준비된 답으로 움직여요. 아래에서 하나만 연결해도 진짜 AI가 일해요.")}</div>}

      {!g ? (
        <div className="aipick">
          <b>{tx("어디 AI를 연결할까요?")}</b>
          {GUIDE.map((x) => (
            <button key={x.id} className="aiopt" onClick={() => { setPick(x.id); setErr(""); }}>
              <span className="mono">{x.emoji}</span>
              <span style={{ display: "grid", textAlign: "left" }}><b>{x.name} {connected(x.id) && <span className="pill ok">{tx("연결됨")}</span>}</b><small className="muted">{x.tag}</small></span>
              <Icon name="chevron" size={18} />
            </button>
          ))}
          <small className="muted">{tx("그록(Grok)·챗GPT·모두의AI 앱의 무료 계정은 프로그램 연결을 허락하지 않아서 여기서 쓸 수 없어요. 그런 서비스가 ‘API 키’를 준다면 [직접 입력]으로 연결할 수 있어요.")}</small>
        </div>
      ) : (
        <div className="card aiguide">
          <div className="row"><button className="iconbtn" aria-label={tx("뒤로")} onClick={() => setPick(null)}><Icon name="back" /></button><span className="mono">{g.emoji}</span><b style={{ fontSize: 18 }}>{g.name}</b></div>
          <ol>{g.steps.map((t) => <li key={t}>{t}</li>)}</ol>
          {g.url && <a className="btn ghost" href={g.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={18} />{tx("키 받으러 가기")}</a>}
          <form className="grid" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); connect(); }}>
            {g.id === "custom" && <>
              <label className="field">{tx("주소")}<input className="input" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} placeholder="http://localhost:11434/v1" /></label>
              <label className="field">{tx("모델 이름")}<input className="input" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder={tx("예: qwen3:8b")} /></label>
            </>}
            <label className="field">{tx("키 붙여 넣기")}
              <input className="input" type="password" autoComplete="off" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} placeholder={g.ph} />
            </label>
            {err && <div className="notice">{err}</div>}
            <button className="btn yellow big" disabled={busy || (g.id !== "custom" && f.key.trim().length < 10) || (g.id === "custom" && !f.base_url.trim())}>{busy ? tx("확인하는 중…") : tx("연결하기")}</button>
          </form>
        </div>
      )}
    </div>
  );
}
