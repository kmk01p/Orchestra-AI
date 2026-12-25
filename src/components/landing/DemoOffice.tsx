"use client";
import { trDeep } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { Scene3D } from "../office/Scene3D";
import type { Kind } from "@/lib/org/types";
import type { Bot, Member, Session } from "../office/Scene";

// 랜딩 화면용: 진짜 서버 없이 '하루 일과'를 자동으로 보여 주는 3D 미리보기
const B = (id: string, name: string, title: string, avatar: number, desk: number, is_system = false): Bot =>
  ({ id, name, title, is_system, avatar, desk, activity: "idle", activity_label: null, activity_target: null });
// 팀장 1명(하나) + 분야별 팀원 5명 + 인사팀
const base: Bot[] = trDeep([
  B("a", "아틀라스", "인사팀 · 비용 관리", 11, -1, true),
  B("L", "하나", "팀장", 5, 0),
  B("r", "서치", "리서치", 0, 1), B("d", "코다", "개발", 2, 2), B("x", "픽셀", "디자인", 4, 3),
  B("m", "카피", "마케팅", 6, 4), B("q", "모아", "검수", 7, 5),
]);
const members: Member[] = [];

type Beat = { set: Record<string, Partial<Bot>>; sessions?: Session[] };
const S = (b: string, label: string, purpose = "work"): Session => ({ id: `s-${b}-${purpose}`, manager_bot_id: b, member_id: null, label, purpose });
const BUG = "[코다 - 예약앱 - 중복 예약 버그 수정]", RES = "[서치 - 시장조사 - 경쟁사 요금 비교]";
const BEATS: Beat[] = trDeep<Beat[]>([
  { set: { L: { activity: "visiting", activity_target: "d" } } },
  { set: { L: { activity: "visiting", activity_target: "r" }, d: { activity: "working", activity_label: BUG } }, sessions: [S("d", BUG)] },
  { set: { d: { activity: "working", activity_label: BUG }, r: { activity: "working", activity_label: RES } }, sessions: [S("d", BUG), S("r", RES)] },
  { set: { q: { activity: "working", activity_label: "[모아 - 예약앱 - 확인]" }, r: { activity: "working", activity_label: RES } }, sessions: [S("q", "[모아 - 예약앱 - 확인]", "review"), S("r", RES)] },
  { set: { d: { activity: "awaiting_approval" }, m: { activity: "meeting" }, x: { activity: "meeting" }, L: { activity: "meeting" } } },
  { set: { d: { activity: "awaiting_approval" }, m: { activity: "meeting" }, x: { activity: "meeting" }, L: { activity: "meeting" } } },
  { set: { r: { activity: "offline" } } },
]);

export function DemoOffice({ kind = "company" as Kind }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % BEATS.length), 3200); return () => clearInterval(t); }, []);
  const beat = BEATS[i];
  const bots = base.map((b) => ({ ...b, ...(beat.set[b.id] ?? {}) }));
  return <Scene3D kind={kind} bots={bots} members={members} sessions={beat.sessions ?? []} pendingApprovals={bots.some((b) => b.activity === "awaiting_approval") ? 1 : 0} height={420} compact />;
}
