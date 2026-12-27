"use client";
import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { findFile, type Site } from "@/lib/preview/files";
import { Icon } from "../Icon";
import { CopyButton, Tip } from "../ui";

type At = { path: string; search: string; hash: string };
const WIDE = 1280, PHONE = 390;
// 체험판은 파일 한 장이라 /preview/frame 주소가 없다 → srcdoc으로 띄운다 (demo/build.mjs가 정해 준다)
const INLINE = process.env.ORCH_DEMO === "1";

/** 결과물이 웹페이지면 실제로 실행한 화면을 보여 준다. 페이지 이동·버튼·장바구니도 눌러 볼 수 있다 */
export function SitePreview({ site, title, big, onBig }: { site: Site; title: string; big: boolean; onBig: () => void }) {
  const [stack, setStack] = useState<At[]>([{ path: site.pages[0].path, search: "", hash: "" }]);
  const [run, setRun] = useState(0);
  const [html, setHtml] = useState<string | null>(null);
  const [phone, setPhone] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null), stage = useRef<HTMLDivElement>(null);
  const store = useRef<Record<string, Record<string, string>>>({});
  const at = stack[stack.length - 1], id = `${run}:${stack.length}:${at.path}${at.search}`;
  const key = useMemo(() => `p${Math.random().toString(36).slice(2)}`, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 리액트 앱 안에서 옮겨 간 주소 (앱이 스스로 그려서 새로 띄우지 않는다)
  const [inner, setInner] = useState<{ key: string; p: string; n: number } | null>(null);
  const deep = inner?.key === key ? inner : null, now = deep ? `@app${deep.p.replace(/[?#].*$/, "")}` : at.path;
  const back = () => { if (deep && deep.n > 0) frame.current?.contentWindow?.postMessage({ orch: key, t: "back" }, "*"); else setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)); };
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const ob = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight })); ob.observe(el);
    return () => ob.disconnect();
  }, []);

  useEffect(() => {
    let on = true;
    setHtml(null); setReady(false); setErrs([]); setNote("");
    import("@/lib/preview/page").then((m) => m.buildPage(site, { key, ...at, store: store.current })).then((h) => on && setHtml(h)).catch((e) => on && setErrs([(e as Error).message]));
    return () => { on = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback((u: string, form = false) => {
    const local = u.replace(/^http:\/\/preview\.local\//, "/");
    if (/^([a-z][\w+.-]*:|\/\/)/i.test(local)) { setNote(tx("바깥 주소는 미리보기에서 열지 않아요: {0}", [local.slice(0, 80)])); return; }
    const [, path, search = "", hash = ""] = local.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/) ?? [, local];
    const f = path ? findFile(site.files, path, at.path) : { path: at.path };
    if (f && site.pages.some((p) => p.path === f.path)) { setNote(""); setStack((s) => [...s.slice(-30), { path: f.path, search, hash }]); }
    else if (site.app && at.path.startsWith("@app") && path && !form) { setNote(""); setStack((s) => [...s.slice(-30), { path: `@app/${path.replace(/^[./]+/, "")}`, search, hash }]); }
    else setNote(form ? tx("체험 화면이라 실제로 보내지는 않아요.") : tx("이 결과물에 없는 페이지예요: {0}", [path!.slice(0, 80)]));
  }, [site, at.path]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const w = frame.current?.contentWindow, m = e.data;
      if (!w || e.source !== w || !m || typeof m !== "object") return;
      if (m.orch === "frame") { if (html) w.postMessage({ html }, "*"); return; }
      if (m.orch !== key) return;
      if (m.t === "go") go(String(m.u).slice(0, 2000), !!m.form);
      else if (m.t === "back") setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
      else if (m.t === "reload") setRun((n) => n + 1);
      else if (m.t === "form") setNote(tx("체험 화면이라 실제로 보내지는 않아요."));
      else if (m.t === "ready") setReady(true);
      else if (m.t === "err") setErrs((l) => (l.length < 5 && !l.includes(String(m.m)) ? [...l, String(m.m)] : l));
      else if (m.t === "route") setInner({ key, p: String(m.p).slice(0, 500), n: Number(m.n) || 0 });
      else if (m.t === "nopage") setNote(tx("이 결과물에 없는 페이지예요: {0}", [String(m.u).slice(0, 80)]));
      else if (m.t === "miss") setErrs((l) => (l.length < 5 ? [...l, tx("불러오지 못한 바깥 파일: {0}", [String(m.u)])] : l));
      else if (m.t === "store" && (m.n === "localStorage" || m.n === "sessionStorage") && m.v && JSON.stringify(m.v).length < 2_000_000) store.current = { ...store.current, [m.n]: m.v };
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [html, key, go]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 5000); return () => clearTimeout(t); }, [note]);

  const small = phone ?? (box.w > 0 && box.w < 640), width = small ? Math.min(PHONE, box.w || PHONE) : Math.max(WIDE, box.w), scale = small ? 1 : Math.min(1, box.w / width);
  return (
    <div className="sitebox">
      <div className="sitebar">
        <button className="iconbtn" disabled={stack.length < 2 && !deep?.n} onClick={back} aria-label={tx("뒤로")} title={tx("뒤로")}><Icon name="back" size={17} /></button>
        <button className="iconbtn" onClick={() => setRun((n) => n + 1)} aria-label={tx("새로고침")} title={tx("새로고침")}><Icon name="refresh" size={17} /></button>
        <select className="select sitepick" value={now} aria-label={tx("페이지 고르기")} onChange={(e) => setStack((s) => [...s, { path: e.target.value, search: "", hash: "" }])}>
          {site.pages.map((p) => { const [file, name] = p.path === "@app/" ? ["/", tx("첫 화면")] : p.label.split("\n"); return <option key={p.path} value={p.path}>{name ? `${name} (${file})` : file}</option>; })}
          {!site.pages.some((p) => p.path === now) && <option value={now}>{now.replace(/^@app/, "")}</option>}
        </select>
        <div className="seg">
          <button className={small ? "" : "on"} aria-pressed={!small} onClick={() => setPhone(false)} aria-label={tx("컴퓨터 화면")} title={tx("컴퓨터 화면")}><Icon name="screen" size={17} /></button>
          <button className={small ? "on" : ""} aria-pressed={small} onClick={() => setPhone(true)} aria-label={tx("휴대폰 화면")} title={tx("휴대폰 화면")}><Icon name="mobile" size={17} /></button>
        </div>
        <button className="iconbtn" onClick={onBig} aria-label={big ? tx("작게 보기") : tx("크게 보기")} title={big ? tx("작게 보기") : tx("크게 보기")}><Icon name={big ? "shrink" : "expand"} size={17} /></button>
      </div>
      <div ref={stage} className={`sitestage ${small ? "phone" : ""}`} aria-busy={!ready}>
        {html && box.w > 0 && <iframe key={key} ref={frame} title={tx("{0} 실행 화면", [title])} sandbox="allow-scripts allow-forms allow-modals" referrerPolicy="no-referrer"
          {...(INLINE ? { srcDoc: html } : { src: "/preview/frame" })} style={{ width, height: box.h / scale, transform: scale < 1 ? `scale(${scale})` : undefined }} />}
        {!html && !errs.length && <p className="muted siteload"><span className="spin" aria-hidden /> {tx("화면을 준비하고 있어요…")}</p>}
        {note && <div className="sitenote" role="status">{note}</div>}
      </div>
      {errs.length > 0 && <details className="siteerr"><summary>{tx("화면에서 문제 {0}개를 찾았어요", [errs.length])}</summary><ul>{errs.map((e, i) => <li key={i}>{e}</li>)}</ul><small>{tx("이 내용을 팀장에게 보내면 고쳐 달라고 할 수 있어요.")}</small><CopyButton text={errs.join("\n")} /></details>}
      <small className="muted fl">{tx("눌러 볼 수 있는 화면이에요")}<Tip>{tx("실제로 눌러 볼 수 있는 화면이에요. 앱과 떨어진 안전한 칸에서 돌고, 결제나 전송은 일어나지 않아요. 회색 그림은 아직 사진이 없는 자리예요.")}</Tip></small>
    </div>
  );
}
