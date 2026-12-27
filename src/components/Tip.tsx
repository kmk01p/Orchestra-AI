"use client";
import { tx } from "@/lib/i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

/**
 * ⓘ 설명: 이름은 화면에 두고 긴 설명만 접어 둔다.
 * 마우스는 올리면, 휴대폰은 누르면 보인다. 창 안에서 잘리지 않게 body에 띄운다.
 */
export function Tip({ children }: { children: ReactNode }) {
  const [show, setShow] = useState<false | "hover" | "pin">(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null), pop = useRef<HTMLSpanElement>(null), id = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = () => { if (timer.current) clearTimeout(timer.current); };
  const leave = () => { hold(); timer.current = setTimeout(() => setShow((s) => (s === "hover" ? false : s)), 120); };
  useEffect(() => hold, []);
  useLayoutEffect(() => {
    if (!show || !btn.current || !pop.current) return;
    const b = btn.current.getBoundingClientRect(), p = pop.current.getBoundingClientRect(), gap = 8;
    const under = b.bottom + gap + p.height <= innerHeight - gap;
    setAt({ left: Math.max(gap, Math.min(b.left + b.width / 2 - p.width / 2, innerWidth - p.width - gap)), top: under ? b.bottom + gap : Math.max(gap, b.top - gap - p.height) });
  }, [show]);
  useEffect(() => {
    if (!show) return;
    const close = () => setShow(false);
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!btn.current?.contains(t) && !pop.current?.contains(t)) close(); };
    // 설명만 닫고, 뒤에 열린 창은 그대로 둔다
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close(); } };
    addEventListener("pointerdown", down, true); addEventListener("keydown", key, true); addEventListener("scroll", close, true); addEventListener("resize", close);
    return () => { removeEventListener("pointerdown", down, true); removeEventListener("keydown", key, true); removeEventListener("scroll", close, true); removeEventListener("resize", close); };
  }, [show]);
  return (
    <>
      <button ref={btn} type="button" className={`tipbtn ${show ? "on" : ""}`} aria-label={tx("설명 보기")} aria-expanded={!!show} aria-describedby={show ? id : undefined}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShow((s) => (s === "pin" ? false : "pin")); }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") { hold(); setShow((s) => s || "hover"); } }} onPointerLeave={leave}><Icon name="info" size={16} /></button>
      {show && createPortal(
        <span ref={pop} id={id} role="tooltip" className="tippop" style={at ?? { left: 0, top: 0, visibility: "hidden" }}
          onClick={(e) => e.stopPropagation()} onPointerEnter={hold} onPointerLeave={leave}>{children}</span>, document.body)}
    </>
  );
}
