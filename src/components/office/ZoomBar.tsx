"use client";
import { tx } from "@/lib/i18n";
import { Icon } from "../Icon";

/** 오피스 확대·축소·처음 크기·크게 보기 (3D와 평면도가 같이 쓴다) */
export function ZoomBar({ zoom, onZoom, onReset, full, onFull }: { zoom: number; onZoom: (factor: number) => void; onReset: () => void; full?: boolean; onFull?: () => void }) {
  return (
    <div className="zoom" role="group" aria-label={tx("오피스 확대")}>
      {onFull && <button className="btn ghost small" onClick={onFull} aria-pressed={!!full} aria-label={full ? tx("원래 크기로") : tx("크게 보기")} title={full ? tx("원래 크기로") : tx("크게 보기")}><Icon name={full ? "shrink" : "expand"} size={18} /></button>}
      <button className="btn ghost small" onClick={() => onZoom(1.35)} aria-label={tx("확대")} title={tx("확대")}><Icon name="plus" size={18} /></button>
      <button className="btn ghost small pct" onClick={onReset} aria-label={tx("처음 크기로")} title={tx("처음 크기로")}>{Math.round(zoom * 100)}%</button>
      <button className="btn ghost small" onClick={() => onZoom(1 / 1.35)} aria-label={tx("축소")} title={tx("축소")}><Icon name="minus" size={18} /></button>
    </div>
  );
}

