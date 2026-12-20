"use client";
import { useEffect, useState } from "react";
import { BUILTIN, hasDict, lang, LANGS, tx } from "@/lib/i18n";
import { chooseLang } from "../Lang";
import { Icon } from "../Icon";
import { api, Drawer } from "../ui";

/** 더 보기 › 언어: 화면 언어 + AI 팀이 일하는 언어. 한국어·영어 밖의 언어는 연결한 AI로 한 번 번역해 둔다 */
export function LangDrawer({ onClose, toast, aiCount, mock }: { onClose: () => void; toast: (m: string) => void; aiCount: number; mock: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [team, setTeam] = useState(true);
  const [teamLang, setTeamLang] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    api<{ language: string; translated: string[] }>("/api/i18n").then((r) => { setTeamLang(r.language); setDone(r.translated); }).catch(() => {});
  }, []);
  const pick = async (code: string) => {
    setBusy(code);
    try {
      let dict: Record<string, string> | null = null;
      if (!hasDict(code)) {
        if (!done.includes(code) && (mock || aiCount === 0)) throw new Error(tx("이 언어는 연결한 AI로 번역해요. 먼저 더 보기 › AI 연결에서 무료 AI를 연결해 주세요."));
        dict = (await api<{ dict: Record<string, string> }>("/api/i18n", "POST", { lang: code })).dict;
      }
      if (team) await api("/api/settings", "PATCH", { language: code });
      chooseLang(code, dict);
      onClose();
    } catch (e) { toast((e as Error).message); }
    finally { setBusy(null); }
  };
  const teamName = LANGS.find((l) => l.code === teamLang)?.native;
  return (
    <Drawer title={<><Icon name="globe" /> {tx("언어")}</>} onClose={onClose}>
      <p className="muted">{tx("화면 글자를 고른 언어로 바꿔요. 한국어와 영어는 바로 바뀌고, 다른 언어는 연결한 AI가 한 번 번역해서 저장해 둬요 (1~2분).")}</p>
      <label className="row" style={{ gap: 8, margin: "12px 0" }}>
        <input type="checkbox" checked={team} onChange={(e) => setTeam(e.target.checked)} />
        <span>{tx("AI 팀도 이 언어로 대답하고 결과물을 쓰기")}</span>
      </label>
      {teamName && <p className="muted" style={{ fontSize: 13 }}>{tx("지금 AI 팀의 언어: {0}", [teamName])}</p>}
      <div className="langlist">
        {LANGS.map((l) => (
          <button key={l.code} className={`chip ${l.code === lang() ? "on" : ""}`} disabled={!!busy} onClick={() => pick(l.code)}>
            <span>{l.native}</span>
            {busy === l.code ? <small>{tx("번역 중…")}</small> : !BUILTIN.includes(l.code) && <small className="muted">{done.includes(l.code) ? tx("번역됨") : tx("AI 번역")}</small>}
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>{tx("AI가 번역한 글은 조금 어색할 수 있어요. 번역이 안 된 글은 영어로 보여요.")}</p>
    </Drawer>
  );
}
