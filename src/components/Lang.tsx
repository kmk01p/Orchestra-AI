"use client";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { BUILTIN, DEFAULT_LANG, EN, hasDict, LANGS, lang, langInfo, onLang, setLang, tx } from "@/lib/i18n";
import { Icon } from "./Icon";

/**
 * 화면 언어
 * - 고른 언어는 이 브라우저(localStorage)와 쿠키에 저장한다. 쿠키는 새 회사를 만들 때 그 회사의 언어로 쓴다.
 * - 한국어·영어 사전은 앱에 들어 있고, 다른 언어는 회사가 연결한 AI로 번역한 사전을 서버에서 받아 온다.
 * - 처음 그릴 때는 서버와 같게 영어로 그리고(하이드레이션), 곧바로 고른 언어로 다시 그린다. 그동안은 화면을 가린다.
 */
const KEY = "orchestra.lang";
const DKEY = (c: string) => `orchestra.dict.${c}`;
export const wantedLang = () => { try { return localStorage.getItem(KEY) || DEFAULT_LANG; } catch { return DEFAULT_LANG; } };

function applyDoc() {
  const c = lang();
  document.documentElement.lang = c;
  document.documentElement.dir = langInfo(c)?.rtl ? "rtl" : "ltr";
  document.documentElement.removeAttribute("data-lang-pending");
}

const fresh = (d: Record<string, string>) => Number(d.__tried) === Object.keys(EN).length;
/** 사전 받아 오기: 들어 있는 사전 → 이 브라우저에 저장해 둔 것(앱이 바뀌지 않았을 때만) → 서버(회사가 AI로 번역해 둔 것) */
export async function loadDict(code: string): Promise<Record<string, string> | null> {
  if (hasDict(code)) return null;
  let local: Record<string, string> | null = null;
  try { const c = localStorage.getItem(DKEY(code)); if (c) local = JSON.parse(c); } catch {}
  if (local && fresh(local)) return local;
  const r = await fetch(`/api/i18n?lang=${encodeURIComponent(code)}`).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => null) as { dict?: Record<string, string>; complete?: boolean } | null : null;
  const dict = j?.dict ?? local;
  if (!dict) return null;
  try { localStorage.setItem(DKEY(code), JSON.stringify(dict)); } catch {}
  // 앱이 업데이트돼 새 글이 생겼으면, 뒤에서 그 글만 번역해 두고 다음 화면부터 쓴다 (로그인한 회사만 가능)
  if (!fresh(dict)) fetch("/api/i18n", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: code }) })
    .then((x) => (x.ok ? x.json() : null)).then((x: { dict?: Record<string, string> } | null) => { if (x?.dict) try { localStorage.setItem(DKEY(code), JSON.stringify(x.dict)); } catch {} })
    .catch(() => {});
  return dict;
}

/** 언어 바꾸기 (화면 + 저장). dict가 있으면 그 사전으로 */
export function chooseLang(code: string, dict?: Record<string, string> | null) {
  try {
    localStorage.setItem(KEY, code);
    if (dict) localStorage.setItem(DKEY(code), JSON.stringify(dict));
  } catch {}
  document.cookie = `orch_lang=${encodeURIComponent(code)}; path=/; max-age=31536000; samesite=lax`;
  setLang(code, dict ?? undefined);
}

export function LangRoot({ children }: { children: ReactNode }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const off = onLang(() => { setV((x) => x + 1); applyDoc(); });
    const want = wantedLang();
    if (want === lang()) applyDoc();
    else if (hasDict(want)) setLang(want);
    else loadDict(want).then((d) => setLang(d ? want : "en", d ?? undefined)).catch(() => setLang("en"));
    return off;
  }, []);
  return <Fragment key={v}>{children}</Fragment>;
}

/** 첫 화면·로그인 화면 위쪽의 작은 언어 버튼 */
export function LangButton() {
  const [open, setOpen] = useState(false);
  const cur = langInfo(lang());
  return (
    <span className="langbtn">
      <button className="btn plain" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} title={tx("언어")}>
        <Icon name="globe" size={18} />{cur?.native ?? "English"}
      </button>
      {open && (
        <span className="langmenu" role="listbox" aria-label={tx("언어")}>
          {LANGS.map((l) => (
            <button key={l.code} role="option" aria-selected={l.code === lang()} className={l.code === lang() ? "on" : ""}
              onClick={async () => { setOpen(false); const d = await loadDict(l.code); chooseLang(l.code, d); }}>
              {l.native}{!BUILTIN.includes(l.code) && <small>{tx("AI 번역")}</small>}
            </button>))}
        </span>
      )}
    </span>
  );
}
