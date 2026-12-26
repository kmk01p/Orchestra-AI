"use client";
import { useCallback, useEffect, useState } from "react";
import { tx } from "@/lib/i18n";
import { api, CloseX } from "../ui";

type Usage = { on: boolean; consent: "yes" | "no" | null; ask: boolean; question: { id: string; title: string } | null };

/** 보내는 것과 보내지 않는 것 (물어볼 때와 설정에 똑같이 보여 준다) */
const What = () => <small className="muted">{tx("보내는 것: 실행 횟수, 결과물 수, 토큰 수, 설문 답, 앱 버전, 운영체제, 무작위 설치 번호. 제목, 대화, 파일, 이름, AI 키는 보내지 않아요.")}</small>;

/** 일이 끝난 뒤 화면 구석에 뜨는 작은 카드: 통계 동의(한 번) 또는 한 문항 설문(하루 한 번) */
export function UsageCard({ done, toast }: { done: number; toast: (m: string) => void }) {
  const [u, setU] = useState<Usage | null>(null);
  const load = useCallback(() => { api<Usage>("/api/usage").then(setU).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load, done]);
  const send = async (b: object, ok: string) => { setU(null); try { await api("/api/usage", "POST", b); if (ok) toast(ok); } catch (e) { toast((e as Error).message); } };
  if (!u?.on) return null;
  if (u.ask) return (
    <section className="usagecard" aria-label={tx("익명 사용 통계")}>
      <div className="row"><b>{tx("익명 사용 통계를 보내도 될까요?")}</b><span className="spacer" /><CloseX onClose={() => setU(null)} /></div>
      <p>{tx("몇 번 썼는지만 알려 주시면 오케스트라를 더 좋게 만드는 데 써요. 거절해도 모든 기능을 똑같이 쓸 수 있고, 비용·안전에서 언제든 바꿀 수 있어요.")}</p>
      <What />
      <div className="row"><button className="btn ghost small" onClick={() => send({ consent: false }, tx("보내지 않을게요"))}>{tx("보내지 않기")}</button>
        <button className="btn ghost small" onClick={() => send({ consent: true }, tx("고마워요. 지금부터의 횟수만 보내요"))}>{tx("통계 보내기")}</button></div>
    </section>
  );
  const q = u.question;
  if (!q) return null;
  const opts: [number, string][] = [[15, tx("30분 안에")], [60, tx("1시간쯤")], [240, tx("반나절")], [480, tx("하루 꼬박")], [1440, tx("사흘 이상")]];
  return (
    <section className="usagecard" aria-label={tx("한 문항 설문")}>
      <div className="row"><b>{tx("이 일을 직접 했다면 얼마나 걸렸을까요?")}</b><span className="spacer" /><CloseX onClose={() => setU(null)} /></div>
      <p>{q.title}</p>
      <div className="chips">{opts.map(([m, l]) => <button key={m} className="chip" onClick={() => send({ taskId: q.id, manual: m }, tx("답해 주셔서 고마워요"))}>{l}</button>)}</div>
      <button className="link" onClick={() => send({ taskId: q.id, manual: null }, "")}>{tx("건너뛰기")}</button>
    </section>
  );
}

/** 비용·안전 설정 안의 켜고 끄기 */
export function UsageSetting({ toast }: { toast: (m: string) => void }) {
  const [u, setU] = useState<Usage | null>(null);
  useEffect(() => { api<Usage>("/api/usage").then(setU).catch(() => {}); }, []);
  if (!u?.on) return null;
  const set = async (yes: boolean) => {
    try { await api("/api/usage", "POST", { consent: yes }); setU({ ...u, consent: yes ? "yes" : "no" }); toast(yes ? tx("고마워요. 지금부터의 횟수만 보내요") : tx("보내지 않을게요")); }
    catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="field">{tx("익명 사용 통계")}
      <div className="chips">
        <button className={`chip ${u.consent === "yes" ? "on" : ""}`} onClick={() => set(true)}>{tx("통계 보내기")}</button>
        <button className={`chip ${u.consent !== "yes" ? "on" : ""}`} onClick={() => set(false)}>{tx("보내지 않기")}</button>
      </div>
      <What />
    </div>
  );
}
