"use client";
import { tx } from "@/lib/i18n";
import { useState } from "react";
import { api, go } from "../ui";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await api(signup ? "/api/auth/signup" : "/api/auth/login", "POST", signup ? f : { email: f.email, password: f.password });
      const me = await api<{ workspace: { ready: boolean } | null }>("/api/me");
      go(me.workspace?.ready ? "/office" : "/start");
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <form className="auth card" onSubmit={submit} style={{ padding: 28 }}>
      <h1>{signup ? tx("계정 만들기") : tx("다시 오셨네요")}</h1>
      <p className="muted" style={{ margin: 0 }}>{signup ? tx("30초면 끝나요. 다음 단계에서 무료 AI를 연결해요.") : tx("이메일과 비밀번호를 넣어 주세요.")}</p>
      {signup && (
        <label className="field">{tx("이름(불러 드릴 이름)")}
          <input className="input" required maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tx("예: 데이비드")} autoComplete="name" />
        </label>
      )}
      <label className="field">{tx("이메일")}
        <input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@example.com" autoComplete="email" />
      </label>
      <label className="field">{tx("비밀번호")}{" "}{signup && <small>{tx("8글자 이상")}</small>}
        <input className="input" type="password" required minLength={signup ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={signup ? "new-password" : "current-password"} />
      </label>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn yellow big" disabled={busy}>{busy ? tx("잠깐만요…") : signup ? tx("가입하고 시작하기") : tx("로그인")}</button>
      <p className="muted" style={{ margin: 0, textAlign: "center" }}>
        {signup ? <>{tx("이미 계정이 있나요?")}{" "}<a href="/login">{tx("로그인")}</a></> : <>{tx("처음이신가요?")}{" "}<a href="/signup">{tx("무료로 가입")}</a></>}
      </p>
    </form>
  );
}
