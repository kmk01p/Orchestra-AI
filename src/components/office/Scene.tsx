"use client";
import { tx } from "@/lib/i18n";
import { WORDS, type Kind } from "@/lib/org/types";
import { css, officeTheme } from "./themes";
import { ZoomBar } from "./ZoomBar";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../Avatar";

// ───────── 데이터 모양 ─────────
export type Bot = {
  id: string; name: string; title: string; is_system: boolean; avatar: number; desk: number;
  activity: "offline" | "arriving" | "idle" | "working" | "visiting" | "meeting" | "awaiting_approval" | "leaving";
  activity_label: string | null; activity_target: string | null; employment?: string;
};
export type Member = { id: string; manager_bot_id: string; name: string; role: string; avatar: number };
export type Session = { id: string; manager_bot_id: string; member_id: string | null; label: string; purpose: string };
export type Pt = { x: number; y: number };

// ───────── 평면도 좌표 (가로 1000 × 세로 620 기준) ─────────
export const W = 1000, H = 620;
export const DOOR: Pt = { x: 40, y: 600 };
const CORRIDOR_TOP = 250, CORRIDOR_MID = 428;
export const ROOMS = {
  meeting: { x: 20, y: 20, w: 280, h: 190 },
  hr: { x: 330, y: 20, w: 230, h: 190 },
  boss: { x: 700, y: 20, w: 280, h: 190 },
};
export const MEETING_SEATS: Pt[] = [{ x: 115, y: 100 }, { x: 205, y: 100 }, { x: 115, y: 185 }, { x: 205, y: 185 }];
export const ATLAS_SEAT: Pt = { x: 445, y: 160 };
export const BOSS_SEAT: Pt = { x: 900, y: 120 };
// 책상 10개: 5칸 × 2줄 (0번 = 팀장, 1번부터 팀원)
export const podCenter = (desk: number): Pt => ({ x: 110 + (desk % 5) * 195, y: 335 + Math.floor((desk % 10) / 5) * 165 });
export const managerSeat = (desk: number): Pt => { const c = podCenter(desk); return { x: c.x, y: c.y + 8 }; };
export const memberSeat = (desk: number, k: number, n: number): Pt => {
  const c = podCenter(desk);
  const span = Math.min(n, 4) - 1;
  return { x: c.x - span * 26 + k * 52, y: c.y + 72 };
};

export function seatOf(b: Bot): Pt {
  return b.is_system ? ATLAS_SEAT : managerSeat(b.desk);
}

export function targetOf(b: Bot, all: Bot[]): Pt {
  switch (b.activity) {
    case "offline": case "leaving": return DOOR;
    case "meeting": {
      const k = all.filter((x) => x.activity === "meeting").sort((a, c) => a.id.localeCompare(c.id)).findIndex((x) => x.id === b.id);
      return MEETING_SEATS[k % 4];
    }
    case "awaiting_approval": {
      const k = all.filter((x) => x.activity === "awaiting_approval").sort((a, c) => a.id.localeCompare(c.id)).findIndex((x) => x.id === b.id);
      return { x: 760 + (k % 3) * 55, y: 190 };
    }
    case "visiting": {
      const t = all.find((x) => x.id === b.activity_target);
      if (t) { const s = seatOf(t); return { x: s.x + 62, y: s.y }; }
      // 일을 끝낸 팀장은 대표실로 달려와 보고한다
      if (b.activity_label?.startsWith("📣")) {
        const k = all.filter((x) => x.activity === "visiting" && !x.activity_target).sort((a, c) => a.id.localeCompare(c.id)).findIndex((x) => x.id === b.id);
        return { x: 790 + (k % 3) * 50, y: 150 };
      }
      return seatOf(b);
    }
    default: return seatOf(b);
  }
}

// 복도를 따라 걷는 경로 (세로 → 가로 → 세로)
export function pathBetween(a: Pt, b: Pt): Pt[] {
  if (Math.hypot(a.x - b.x, a.y - b.y) < 2) return [];
  const lane = a.y > CORRIDOR_MID && b.y > CORRIDOR_MID ? 590 : a.y > CORRIDOR_MID - 20 && b.y > CORRIDOR_MID - 20 ? CORRIDOR_MID : CORRIDOR_TOP;
  if (Math.abs(a.y - b.y) < 4 && Math.abs(a.y - lane) < 4) return [b];
  return [{ x: a.x, y: lane }, { x: b.x, y: lane }, b];
}

type Motion = { pos: Pt; path: Pt[]; target: Pt; gone: boolean };

export function Scene2D({
  kind, bots, members, sessions, selected, onSelect, onBoss, bossLabel, pendingApprovals = 0, design,
}: { design?: string;
  kind: Kind; bots: Bot[]; members: Member[]; sessions: Session[];
  selected?: string | null; onSelect?: (id: string) => void; onBoss?: () => void; bossLabel?: string; pendingApprovals?: number;
}) {
  const motion = useRef(new Map<string, Motion>());
  const [, setTick] = useState(0);
  const campus = kind === "university" && (!design || design === "basic"), T = officeTheme(design, kind);
  const look = T.id === "basic" ? undefined : { background: css(T.floor), "--rm": css(T.meeting), "--rh": css(T.hr), "--rb": css(T.boss), "--dk": css(T.desk), "--tr": css(T.trim), "--lf": css(T.leaf) } as React.CSSProperties;
  const w = WORDS[kind];
  const words = { meeting: w.meeting, hr: tx("인사·인프라실"), boss: w.bossRoom, me: tx("{0} (나)", [w.boss]), desks: tx("업무 공간") };

  // 목표 위치가 바뀐 아바타는 복도를 따라 걸어가게 경로를 만든다
  for (const b of bots) {
    const target = targetOf(b, bots);
    let m = motion.current.get(b.id);
    if (!m) {
      const start = b.activity === "arriving" ? DOOR : target;
      m = { pos: start, path: b.activity === "arriving" ? pathBetween(DOOR, target) : [], target, gone: b.activity === "offline" };
      motion.current.set(b.id, m);
    } else if (m.target.x !== target.x || m.target.y !== target.y) {
      if (m.gone) m.pos = DOOR;
      m.path = pathBetween(m.pos, target);
      m.target = target;
      m.gone = false;
    }
  }

  useEffect(() => {
    let raf = 0, last = performance.now();
    const speed = 210; // 초당 이동 거리
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let moving = false;
      for (const m of motion.current.values()) {
        if (!m.path.length) continue;
        moving = true;
        let budget = speed * dt;
        while (budget > 0 && m.path.length) {
          const n = m.path[0];
          const d = Math.hypot(n.x - m.pos.x, n.y - m.pos.y);
          if (d <= budget) { m.pos = n; m.path.shift(); budget -= d; }
          else { m.pos = { x: m.pos.x + ((n.x - m.pos.x) / d) * budget, y: m.pos.y + ((n.y - m.pos.y) / d) * budget }; budget = 0; }
        }
      }
      if (moving) setTick((t) => t + 1);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const pct = (p: Pt) => ({ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` });
  const box = (r: { x: number; y: number; w: number; h: number }) => ({ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%`, width: `${(r.w / W) * 100}%`, height: `${(r.h / H) * 100}%` });
  const managers = bots.filter((b) => !b.is_system && b.activity !== "offline" || (!b.is_system && motion.current.get(b.id)?.path.length));
  const deskBots = bots.filter((b) => !b.is_system);
  const typingMembers = new Set(sessions.map((s) => s.member_id).filter(Boolean));
  const busyManagers = new Set(sessions.map((s) => s.manager_bot_id));
  void managers;

  return (
    <div className={`scene ${campus ? "campus" : ""} ${look ? "themed" : ""}`} style={look} role="img" aria-label={tx("{0} 평면도", [words.desks])}>
      <div className="floor" />
      {/* 방 */}
      <div className="room" style={box(ROOMS.meeting)}><span className="rname">{words.meeting}</span></div>
      <div className="furn round" style={box({ x: 120, y: 85, w: 80, h: 80 })} />
      <div className="room" style={box(ROOMS.hr)}><span className="rname">{words.hr}</span></div>
      <div className="desk" style={box({ x: 395, y: 92, w: 100, h: 30 })} />
      <div className="monitor" style={box({ x: 433, y: 96, w: 24, h: 14 })} />
      <div className="room boss" style={box(ROOMS.boss)} onClick={onBoss} title={tx("{0} — 결재함 열기", [words.boss])}>
        <span className="rname">{words.boss}{pendingApprovals ? tx(" · 결재 {0}건", [pendingApprovals]) : ""}</span>
      </div>
      <div className="desk" style={box({ x: 850, y: 60, w: 110, h: 34 })} />
      <div className="plant" style={{ ...pct({ x: 600, y: 40 }) }} />
      <div className="plant" style={{ ...pct({ x: 640, y: 40 }) }} />
      <div className="plant" style={{ ...pct({ x: 960, y: 580 }) }} />
      <div className="door" style={box({ x: 4, y: 560, w: 60, h: 52 })}>{tx("입구")}</div>

      {/* 팀장 책상(팟) + 팀원 자리 */}
      {deskBots.filter((b) => b.activity !== "offline" || motion.current.get(b.id)?.path.length).map((b) => {
        const c = podCenter(b.desk);
        const mem = members.filter((m) => m.manager_bot_id === b.id).slice(0, 4);
        const on = b.activity === "working" || busyManagers.has(b.id);
        return (
          <div key={`pod-${b.id}`}>
            <div className="desk pod" onClick={() => onSelect?.(b.id)} style={box({ x: c.x - 62, y: c.y - 52, w: 124, h: 32 })} />
            <div className={`monitor ${on ? "on" : ""}`} style={box({ x: c.x - 14, y: c.y - 48, w: 28, h: 16 })} />
            {mem.length > 0 && <div className="desk" style={box({ x: c.x - Math.max(mem.length - 1, 0) * 26 - 24, y: c.y + 34, w: Math.max(mem.length - 1, 0) * 52 + 48, h: 16 })} />}
            {mem.map((m, k) => {
              const p = memberSeat(b.desk, k, mem.length);
              return <div key={m.id} className={`monitor ${typingMembers.has(m.id) ? "on" : ""}`} style={box({ x: p.x - 9, y: c.y + 36, w: 18, h: 10 })} />;
            })}
            <div className="nameplate" style={pct({ x: c.x, y: c.y - 70 })}>{b.name} · {b.title.replace(/\s*\(계약직\)/, "")}{b.employment === "contract" ? tx(" · 계약") : ""}</div>
            {b.activity === "working" && b.activity_label && <div className="tag" style={pct({ x: c.x, y: c.y - 82 })}>{b.activity_label}</div>}
            {mem.map((m, k) => {
              const p = memberSeat(b.desk, k, mem.length);
              const typing = typingMembers.has(m.id);
              return (
                <div key={`a-${m.id}`} className={`avatar small ${typing ? "typing" : ""}`} style={pct(p)} onClick={() => onSelect?.(b.id)} title={`${m.name} · ${m.role}`}>
                  <Avatar n={m.avatar} worker />
                  <span className="nm">{m.name}</span>
                </div>
              );
            })}
          </div>
        );
      })}

      {/* 나 (대표/총장) */}
      <div className="avatar" style={pct(BOSS_SEAT)} onClick={onBoss} title={tx("나")}>
        <Avatar n={5} />
        <span className="nm">{bossLabel ?? words.me}</span>
      </div>

      {/* 팀장 봇 아바타 */}
      {bots.map((b) => {
        const m = motion.current.get(b.id)!;
        const walking = m.path.length > 0;
        const atDoor = Math.hypot(m.pos.x - DOOR.x, m.pos.y - DOOR.y) < 3;
        const gone = (b.activity === "offline" || b.activity === "leaving") && atDoor && !walking;
        const typing = b.activity === "working" && !walking;
        return (
          <div key={b.id} className={`avatar ${walking ? "walking" : ""} ${typing ? "typing" : ""} ${gone ? "gone" : ""} ${selected === b.id ? "sel" : ""}`}
            style={pct(m.pos)} onClick={() => onSelect?.(b.id)} title={`${b.name} · ${b.title}`}>
            {b.activity === "awaiting_approval" && !walking && <span className="bang">!</span>}
            {(b.activity === "meeting" || b.activity === "visiting") && !walking && <span className="dots">💬</span>}
            <Avatar n={b.avatar} system={b.is_system} />
            <span className="nm">{b.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/** 평면도 확대: 바탕을 크게 그리고, 넘치는 부분은 끌거나 스크롤해서 본다 */
export function Scene2DZoom({ full, onFull, ...props }: Parameters<typeof Scene2D>[0] & { full?: boolean; onFull?: () => void }) {
  const [zoom, setZoom] = useState(1);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const to = (z: number) => {
    const el = box.current, next = Math.max(1, Math.min(4, z));
    // 보고 있던 가운데가 그대로 가운데에 있게
    const cx = el ? (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth : 0.5, cy = el ? (el.scrollTop + el.clientHeight / 2) / el.scrollHeight : 0.5;
    setZoom(next);
    requestAnimationFrame(() => { if (el) { el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2; el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2; } });
  };
  return (
    <div className="scene2dz">
      <div ref={box} className={`pan ${zoom > 1 ? "on" : ""}`}
        onPointerDown={(e) => { if (e.pointerType === "mouse") drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current, el = box.current;
          if (!d || !el || !e.buttons) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
          d.moved = true; el.scrollLeft -= e.clientX - d.x; el.scrollTop -= e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
        }}
        onClickCapture={(e) => { if (drag.current?.moved) e.stopPropagation(); drag.current = null; }}>
        <div style={{ width: `${zoom * 100}%`, minWidth: "100%" }}><Scene2D {...props} /></div>
      </div>
      <ZoomBar zoom={zoom} onZoom={(f) => to(zoom * f)} onReset={() => to(1)} full={full} onFull={onFull} />
    </div>
  );
}
