"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { tx } from "@/lib/i18n";
import { Avatar } from "../Avatar";
import { CloseX } from "../ui";

/**
 * 처음 들어왔을 때의 안내 (게임 튜토리얼처럼): 팀장이 화면을 하나씩 짚어 가며 설명한다.
 * 짚는 곳만 밝게 보이고, [다음]을 누르면 다음 곳으로 간다. 언제든 건너뛸 수 있고, 다시 볼 수 있다.
 */
export type TourStep = {
  /** 어느 페이지의 설명인지 (제목 위에 보인다) */
  page: string; title: string; text: string;
  /** 짚을 곳 (CSS 선택자). 없거나 화면에 안 보이면 가운데에 보여 준다 */
  at?: string;
  /** 이 설명을 보여 주기 전에 화면을 바꾸는 일 */
  go?: () => void;
};
type Box = { x: number; y: number; w: number; h: number };
const PAD = 8, GAP = 14;

export const tourSeen = (key: string) => { try { return !!localStorage.getItem(key); } catch { return true; } };
const markSeen = (key: string) => { try { localStorage.setItem(key, "1"); } catch { /* 저장소가 막힌 브라우저 */ } };

export function Tour({ steps, avatar, name, storeKey, onClose }: { steps: TourStep[]; avatar: number; name: string; storeKey: string; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const list = useRef(steps);
  list.current = steps;
  const step = steps[i], last = i === steps.length - 1;

  const close = useCallback(() => { markSeen(storeKey); onClose(); }, [storeKey, onClose]);
  const move = useCallback((d: number) => { setI((n) => Math.max(0, Math.min(list.current.length - 1, n + d))); }, []);

  // 화면을 바꾸고, 짚을 곳을 계속 따라간다 (화면이 늦게 뜨거나 크기가 바뀌어도)
  useEffect(() => {
    const s = list.current[i];
    s.go?.();
    let live = true, first = true;
    const look = () => {
      if (!live) return;
      const el = s.at ? [...document.querySelectorAll<HTMLElement>(s.at)].find((e) => e.offsetWidth > 0 && e.offsetHeight > 0) : null;
      if (el && first) { first = false; el.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      const r = el?.getBoundingClientRect();
      const x = r ? Math.max(4, r.left - PAD) : 0, y = r ? Math.max(4, r.top - PAD) : 0;
      const next = r ? { x, y, w: Math.min(innerWidth - 4, r.right + PAD) - x, h: Math.min(innerHeight - 4, r.bottom + PAD) - y } : null;
      setBox((b) => (JSON.stringify(b) === JSON.stringify(next) ? b : next));
    };
    const a = requestAnimationFrame(look);
    const t = setInterval(look, 200);
    return () => { live = false; cancelAnimationFrame(a); clearInterval(t); };
  }, [i]);

  // 설명 카드 자리: 짚은 곳의 아래 → 위 → 오른쪽 → 왼쪽 중 들어가는 곳. 다 안 들어가면(큰 화면을 짚을 때) 그 안쪽 아래
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
    const cx = (v: number) => Math.max(12, Math.min(vw - w - 12, v)), cy = (v: number) => Math.max(12, Math.min(vh - h - 12, v));
    if (!box) { setPos({ left: cx((vw - w) / 2), top: cy((vh - h) / 2) }); return; }
    const mid = box.x + box.w / 2 - w / 2;
    if (box.y + box.h + GAP + h < vh - 8) setPos({ left: cx(mid), top: box.y + box.h + GAP });
    else if (box.y - GAP - h > 8) setPos({ left: cx(mid), top: box.y - GAP - h });
    else if (box.x + box.w + GAP + w < vw - 8) setPos({ left: box.x + box.w + GAP, top: cy(box.y) });
    else if (box.x - GAP - w > 8) setPos({ left: box.x - GAP - w, top: cy(box.y) });
    else setPos({ left: cx(mid), top: cy(box.y + box.h - h - 20) });
  }, [box, i]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") { if (!last) move(1); }
      else if (e.key === "ArrowLeft") move(-1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [close, move, last]);
  useEffect(() => { card.current?.querySelector<HTMLButtonElement>(".next")?.focus({ preventScroll: true }); }, [i]);

  return (
    <div className={`tour ${box ? "" : "plain"}`} onClick={(e) => e.stopPropagation()}>
      {box && <div className="tourspot" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      <div ref={card} className="tourcard" role="dialog" aria-modal aria-label={step.title} style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }}>
        <CloseX onClose={close} />
        <div className="tourwho"><span className="tourface"><Avatar n={avatar} /></span><span><b>{name}</b><small>{step.page}</small></span></div>
        <div aria-live="polite"><h2>{step.title}</h2><p>{step.text}</p></div>
        <div className="progress thin" aria-label={tx("{0}/{1}번째 설명", [i + 1, steps.length])}><i style={{ width: `${((i + 1) / steps.length) * 100}%` }} /></div>
        <div className="row">
          <small className="muted">{i + 1} / {steps.length}</small><span className="spacer" />
          {!last && <button className="btn plain small" onClick={close}>{tx("건너뛰기")}</button>}
          {i > 0 && <button className="btn ghost small" onClick={() => move(-1)}>{tx("이전")}</button>}
          <button className="btn yellow small next" onClick={() => (last ? close() : move(1))}>{last ? tx("시작하기") : tx("다음")}</button>
        </div>
      </div>
    </div>
  );
}
