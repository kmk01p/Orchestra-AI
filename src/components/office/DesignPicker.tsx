"use client";
import { tx } from "@/lib/i18n";
import { useState } from "react";
import { api, CloseX } from "../ui";
import { css, OFFICES, type OfficeTheme } from "./themes";

/** 오피스 디자인 고르기: 누르면 바로 바뀐다. 프로젝트마다 다르게 고를 수 있다 */
export function DesignPicker({ now, onClose, onPicked, toast }: { now: string; onClose: () => void; onPicked: () => void; toast: (m: string) => void }) {
  const [cur, setCur] = useState(now);
  const pick = async (t: OfficeTheme) => { const old = cur; setCur(t.id); try { await api("/api/settings", "PATCH", { office_design: t.id }); onPicked(); toast(tx("{0} 디자인으로 바꿨어요", [t.name])); } catch (e) { setCur(old); toast((e as Error).message); } };
  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={tx("오피스 디자인")} onClick={(e) => e.stopPropagation()}>
        <div className="dhead"><b>{tx("오피스 디자인")}</b><span className="spacer" /><CloseX onClose={onClose} /></div>
        <div className="dbody">
          <small className="muted">{tx("누르면 바로 바뀌어요. 프로젝트마다 다르게 꾸밀 수 있어요.")}</small>
          <div className="dsgrid">{OFFICES.map((t) => <button type="button" key={t.id} className={`dscard ${cur === t.id ? "on" : ""}`} aria-pressed={cur === t.id} onClick={() => pick(t)}><Mini t={t} /><b>{t.name}</b><small>{t.desc}</small></button>)}</div>
        </div>
      </div>
    </div>
  );
}
/** 작은 방 그림: 그 디자인의 진짜 색으로 그린다 */
function Mini({ t }: { t: OfficeTheme }) {
  const sky = t.sky.match(/#[0-9a-f]{6}/gi)?.at(-1) ?? "#eef0f4", open = t.wallStyle === "open", win = t.dark ? "#ffd98a" : "#bfe3f5";
  const desk = (x: number, y: number) => <g key={`${x}${y}`}><path d={`M${x} ${y}l16 8-10 5-16-8z`} fill={css(t.desk)} /><path d={`M${x + 1} ${y - 5}l7 3.5v5l-7-3.5z`} fill={css(t.chair)} /></g>;
  return (
    <svg className="dsart" viewBox="0 0 150 92" aria-hidden><rect width="150" height="92" fill={sky} />
      <path d="M75 26l64 30-64 32L11 56z" fill={css(t.ground)} transform="translate(0 3)" /><path d="M75 26l56 27-56 28-56-28z" fill={css(t.floor)} />
      {open ? [22, 38, 54, 96, 112, 128].map((x, i) => <circle key={x} cx={x} cy={i < 3 ? 48 - i * 8 : 32 + (i - 3) * 8} r="8" fill={css(t.leaf)} />)
        : <><path d="M19 53V33L75 6v20z" fill={css(t.wall)} /><path d="M75 26V6l56 27v20z" fill={css(t.wall)} opacity=".88" /><path d="M19 33L75 6l56 27" fill="none" stroke={css(t.trim)} strokeWidth="2" />
          {[29, 45, 61].map((x, i) => <path key={x} d={`M${x} ${42 - i * 7.7}l9-4.3v9l-9 4.3z`} fill={win} />)}{[86, 102, 118].map((x, i) => <path key={x} d={`M${x} ${22 + i * 7.7}l9 4.3v9l-9-4.3z`} fill={win} />)}</>}
      <path d="M75 34l22 11-22 11-22-11z" fill={css(t.meeting)} />{[desk(52, 54), desk(74, 62), desk(98, 52)]}
    </svg>
  );
}
