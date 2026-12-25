"use client";
import { tx } from "@/lib/i18n";
import { WORDS, type Kind } from "@/lib/org/types";
import { ZoomBar } from "./ZoomBar";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildDecor, buildFloor, buildWalls, type Kit } from "./decor";
import { officeTheme, type OfficeTheme } from "./themes";
import { decodeLook, defaultLook, HAIR as LOOK_HAIR, hasTie, isPhoto, tieOf, SHIRTS as LOOK_SHIRTS, SKIN as LOOK_SKIN } from "@/lib/avatar-look";
import {
  ATLAS_SEAT, BOSS_SEAT, DOOR, H, MEETING_SEATS, ROOMS, W, Scene2D, memberSeat, pathBetween, podCenter, targetOf,
  type Bot, type Member, type Pt, type Session,
} from "./Scene";

/**
 * 3D 미니어처 가상 오피스 / 캠퍼스 (three.js, 아이소메트릭 시점)
 * - 모든 모델은 코드로 만든 단순 도형(로우폴리)이라 외부 그림 파일이 필요 없다.
 * - 아바타 위치·경로 계산은 2D 평면도와 같은 규칙(Scene.tsx)을 그대로 쓴다.
 * - 이름표·말풍선은 HTML로 겹쳐 그려서 한글이 선명하게 보인다.
 */

type Props = {
  kind: Kind; bots: Bot[]; members: Member[]; sessions: Session[];
  selected?: string | null; onSelect?: (id: string) => void; onBoss?: () => void; bossLabel?: string;
  pendingApprovals?: number; height?: string | number; compact?: boolean;
  /** 전체 화면으로 크게 보기 */
  full?: boolean; onFull?: () => void;
  /** 오피스 디자인 (themes.ts) */ design?: string;
};

const S = 1 / 50; // 평면도 1px → 3D 0.02m
const wx = (x: number) => (x - W / 2) * S;
const wz = (y: number) => (y - H / 2) * S;

const BOOKS = [0x2f3e5c, 0x5b7fa6, 0x8a4b52, 0xb08d62, 0x3f7276, 0x6b7280, 0xc8b79c, 0x4f6f64]; // 책장 서류철
const PANTS = [0x2a3040, 0x3a3f4b, 0x23262e, 0x4a4640];

const mat = (color: number | string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ───────── 캐릭터 ─────────
type Char = {
  group: THREE.Group; body: THREE.Group; legs: THREE.Mesh[]; arms: THREE.Mesh[];
  pos: Pt; path: Pt[]; target: Pt; facing: number; gone: boolean; worker: boolean;
};

function makeChar(n: number, opts: { system?: boolean; worker?: boolean; boss?: boolean } = {}): Char {
  // 사진을 올린 팀원은 몸은 기본 모습, 얼굴에 사진을 붙인다
  const photo = isPhoto(n) ? -n : 0;
  const l = photo ? defaultLook(photo) : decodeLook(n);
  const i = l.shirt;
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  // 어른 비율(작은 머리·긴 다리)의 회사원: 재킷 + 흰 셔츠 + (짝수 옷은) 넥타이
  const jacket = mat(opts.system ? 0x1b1f2a : opts.boss ? 0x1d2433 : LOOK_SHIRTS[l.shirt]);
  const lapel = mat(opts.system ? 0x11141c : opts.boss ? 0x121724 : LOOK_SHIRTS[l.shirt]); lapel.color.multiplyScalar(opts.system || opts.boss ? 1 : 0.62);
  const white = mat(0xffffff);
  const skin = mat(LOOK_SKIN[l.skin]);
  const pants = mat(opts.boss ? 0x1d2433 : PANTS[i % PANTS.length]);
  const shoe = mat(0x1c1c1c);
  const hair = mat(LOOK_HAIR[l.hair]);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; body.add(mesh); return mesh;
  };
  const legs = [-0.062, 0.062].map((x) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 4, 10), pants);
    leg.geometry.translate(0, -0.115, 0);
    leg.position.set(x, 0.285, 0);
    leg.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 0.13), shoe);
    foot.position.set(0, -0.255, 0.025);
    leg.add(foot);
    body.add(leg);
    return leg;
  });
  // 몸통: 어깨가 넓고 허리가 좁은 재킷
  const torso = add(new THREE.CylinderGeometry(0.155, 0.125, 0.3, 18), jacket, 0, 0.43, 0); torso.scale.z = 0.72;
  const shoulders = add(new THREE.SphereGeometry(0.155, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), jacket, 0, 0.58, 0); shoulders.scale.set(1, 0.42, 0.72);
  // 셔츠 앞판과 옷깃
  add(new THREE.BoxGeometry(0.075, 0.2, 0.02), white, 0, 0.5, 0.104);
  for (const sx of [-1, 1]) { const lp = add(new THREE.BoxGeometry(0.038, 0.22, 0.022), lapel, sx * 0.052, 0.485, 0.108); lp.rotation.z = sx * -0.2; }
  if (opts.system || opts.boss || hasTie(l.shirt)) {
    const t = mat(opts.system ? 0x1240e0 : opts.boss ? 0x9b2c34 : tieOf(l.shirt));
    add(new THREE.BoxGeometry(0.03, 0.14, 0.012), t, 0, 0.485, 0.12);
    add(new THREE.BoxGeometry(0.036, 0.026, 0.016), t, 0, 0.57, 0.116);
  }
  if (l.extra === 2 && !opts.boss && !opts.system) { // 사원증
    const strap = mat(0x1240e0);
    for (const sx of [-1, 1]) { const st = add(new THREE.BoxGeometry(0.012, 0.2, 0.01), strap, sx * 0.034, 0.5, 0.126); st.rotation.z = sx * 0.28; }
    add(new THREE.BoxGeometry(0.062, 0.078, 0.01), white, 0, 0.39, 0.126);
    add(new THREE.BoxGeometry(0.062, 0.02, 0.012), strap, 0, 0.42, 0.127);
  }
  const arms = [-0.178, 0.178].map((x) => {
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.19, 4, 10), jacket);
    a.geometry.translate(0, -0.1, 0);
    a.position.set(x, 0.58, 0);
    a.castShadow = true;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.025, 10), white);
    cuff.position.y = -0.222;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), skin);
    hand.position.y = -0.25;
    a.add(cuff, hand);
    body.add(a);
    return a;
  });
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10), skin, 0, 0.665, 0);
  const HY = 0.79;
  const head = add(new THREE.SphereGeometry(0.125, 22, 18), skin, 0, HY, 0); head.scale.set(0.94, 1.08, 0.96);
  if (photo || l.style < 3) {
    const cap = add(new THREE.SphereGeometry(0.133, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, HY + 0.014, -0.008);
    cap.rotation.x = -0.32; cap.scale.set(0.97, 1.08, 1);
    if (!photo && l.style === 1) { const part = add(new THREE.SphereGeometry(0.07, 14, 10), hair, -0.045, HY + 0.1, 0.055); part.scale.set(1.15, 0.55, 0.8); part.rotation.z = 0.35; }
    if (!photo && l.style === 2) { const back = add(new THREE.CapsuleGeometry(0.1, 0.12, 4, 14), hair, 0, HY - 0.07, -0.062); back.scale.set(1.12, 1, 0.55); }
  }
  if (photo) {
    // 얼굴 앞에 둥근 사진
    const tex = new THREE.TextureLoader().load(`/api/avatars/${photo}`);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.115, 24), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(0, HY, 0.126);
    body.add(face);
  } else {
    const eyeM = mat(0x1c1c1c);
    for (const x of [-0.042, 0.042]) {
      add(new THREE.SphereGeometry(0.0135, 8, 6), eyeM, x, HY + 0.01, 0.113);
      const brow = add(new THREE.BoxGeometry(0.034, 0.007, 0.008), l.style === 3 ? eyeM : hair, x, HY + 0.042, 0.112); brow.castShadow = false;
      if (l.extra === 1) add(new THREE.TorusGeometry(0.028, 0.005, 6, 18), eyeM, x, HY + 0.01, 0.12);
    }
  }
  if (opts.worker || l.extra === 3) {
    add(new THREE.TorusGeometry(0.135, 0.011, 6, 22, Math.PI), mat(0x2b2b28), 0, HY + 0.015, 0);
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 12), mat(0x2b2b28), sx * 0.13, HY, 0).rotation.z = Math.PI / 2;
  }
  g.scale.setScalar(opts.worker ? 1.15 : 1.42);
  return { group: g, body, legs, arms, pos: { x: 0, y: 0 }, path: [], target: { x: 0, y: 0 }, facing: Math.PI, gone: false, worker: !!opts.worker };
}

// ───────── 정적인 건물·가구 ─────────
function buildOffice(root: THREE.Group, T: OfficeTheme) {
  const ground = box(26, 0.3, 18, mat(T.ground), 0, -0.3, 0);
  root.add(ground);
  const floor = box(W * S + 0.4, 0.16, H * S + 0.4, mat(T.floor), 0, -0.08, 0);
  root.add(floor);
  // 방: 색 바닥 + 낮은 칸막이 벽(아래쪽 가운데는 출입구)
  const room = (r: { x: number; y: number; w: number; h: number }, color: number) => {
    const f = box(r.w * S, 0.02, r.h * S, mat(color), wx(r.x + r.w / 2), 0.011, wz(r.y + r.h / 2));
    f.castShadow = false;
    root.add(f);
    const pm = mat(T.glass, { transparent: true, opacity: 0.55 });
    const fm = mat(T.trim);
    const hgt = 0.55;
    // 오른쪽·왼쪽 칸막이 (반투명 유리)
    root.add(box(0.05, hgt, r.h * S, pm, wx(r.x), hgt / 2, wz(r.y + r.h / 2)));
    root.add(box(0.05, hgt, r.h * S, pm, wx(r.x + r.w), hgt / 2, wz(r.y + r.h / 2)));
    // 아래쪽(복도 쪽) 유리벽 — 가운데 문
    const gap = 1.2, side = (r.w * S - gap) / 2;
    root.add(box(side, hgt, 0.05, pm, wx(r.x) + side / 2, hgt / 2, wz(r.y + r.h)));
    root.add(box(side, hgt, 0.05, pm, wx(r.x + r.w) - side / 2, hgt / 2, wz(r.y + r.h)));
    root.add(box(r.w * S, 0.04, 0.07, fm, wx(r.x + r.w / 2), hgt, wz(r.y + r.h)));
  };
  room(ROOMS.meeting, T.meeting);
  room(ROOMS.hr, T.hr);
  room(ROOMS.boss, T.boss);

  const deskM = mat(T.desk);
  const legM = mat(T.leg);
  const desk = (cx: number, cz: number, w: number, d: number) => {
    const g = new THREE.Group();
    g.add(box(w, 0.05, d, deskM, 0, 0.42, 0));
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.04, 0.4, 0.04, legM, sx * (w / 2 - 0.05), 0.2, sz * (d / 2 - 0.05)));
    g.position.set(cx, 0, cz);
    return g;
  };
  // 회의실: 원탁 + 의자 + 화이트보드
  const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 32), deskM);
  tbl.position.set(wx(160), 0.42, wz(142));
  tbl.castShadow = tbl.receiveShadow = true;
  root.add(tbl);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.4, 12), legM);
  stem.position.set(wx(160), 0.2, wz(142));
  root.add(stem);
  root.add(box(1.6, 0.7, 0.04, mat(0xffffff), wx(160), 0.75, wz(22)));
  // 인사실: 책상 + 책장
  root.add(desk(wx(445), wz(115), 2.0, 0.6));
  const shelf = box(0.9, 1.0, 0.3, mat(0x9c7a54), wx(520), 0.5, wz(35));
  root.add(shelf);
  for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) root.add(box(0.16, 0.22, 0.22, mat(BOOKS[(k * 4 + j) % BOOKS.length]), wx(498) + j * 0.19 - 0.18, 0.22 + k * 0.3, wz(38)));
  // 대표실: 큰 책상 + 러그 + 소파
  root.add(desk(wx(900), wz(78), 2.2, 0.7));
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.015, 32), mat(T.rug, { roughness: 1 }));
  rug.position.set(wx(810), 0.02, wz(150));
  rug.receiveShadow = true;
  root.add(rug);
  root.add(box(1.2, 0.3, 0.45, mat(T.sofa), wx(760), 0.15, wz(60)));
  root.add(box(1.2, 0.35, 0.12, mat(T.sofa), wx(760), 0.35, wz(48)));
  // 입구 (노란 문 + 매트)
  root.add(box(1.4, 0.02, 0.9, mat(T.mat), wx(DOOR.x + 10), 0.012, wz(DOOR.y - 10)));
  root.add(box(0.1, 1.1, 0.1, mat(T.trim), wx(DOOR.x - 25), 0.55, wz(H) + 0.1));
  root.add(box(0.1, 1.1, 0.1, mat(T.trim), wx(DOOR.x + 45), 0.55, wz(H) + 0.1));
  root.add(box(1.5, 0.1, 0.1, mat(T.trim), wx(DOOR.x + 10), 1.1, wz(H) + 0.1));
  // 화분
  const plant = (x: number, y: number, s = 1) => {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 12), mat(0xf1f3f5));
    pot.position.y = 0.11;
    g.add(pot);
    for (const [ox, oy, oz, r] of [[0, 0.42, 0, 0.2], [0.1, 0.55, 0.05, 0.14], [-0.08, 0.5, -0.06, 0.15]]) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(T.leaf, { flatShading: true }));
      leaf.position.set(ox, oy, oz);
      leaf.castShadow = true;
      g.add(leaf);
    }
    g.position.set(wx(x), 0, wz(y));
    g.scale.setScalar(s);
    root.add(g);
  };
  plant(605, 40); plant(650, 40, 0.8); plant(975, 590); plant(320, 590, 0.9); plant(975, 240);
  // 정수기
  root.add(box(0.3, 0.8, 0.3, mat(0xf1f3f5), wx(640), 0.4, wz(225)));
  const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 12), mat(0x74c0fc, { transparent: true, opacity: 0.7 }));
  jug.position.set(wx(640), 0.95, wz(225));
  root.add(jug);
  const kit: Kit = { root, T, S, wx, wz, mat, box, plant };
  buildFloor(kit); buildWalls(kit); buildDecor(kit);
  return { desk };
}

// ───────── 팀장 책상 묶음(팟) ─────────
type Pod = { group: THREE.Group; screen: THREE.MeshStandardMaterial; memberScreens: Map<string, THREE.MeshStandardMaterial>; key: string };
function buildPod(T: OfficeTheme, botId: string, deskIdx: number, mems: Member[]): Pod {
  const g = new THREE.Group();
  const c = podCenter(deskIdx);
  const deskM = mat(T.desk);
  const legM = mat(T.leg);
  const top = box(2.5, 0.05, 0.62, deskM, wx(c.x), 0.42, wz(c.y - 36));
  top.userData.botId = botId;
  g.add(top);
  for (const sx of [-1, 1]) g.add(box(0.05, 0.4, 0.55, legM, wx(c.x) + sx * 1.18, 0.2, wz(c.y - 36)));
  const screen = mat(0x343a40, { emissive: 0x000000 });
  const mon = box(0.56, 0.34, 0.04, mat(0x2b2b28), wx(c.x), 0.68, wz(c.y - 46));
  g.add(mon);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.28), screen);
  sc.position.set(wx(c.x), 0.68, wz(c.y - 46) + 0.025);
  g.add(sc);
  g.add(box(0.06, 0.16, 0.06, legM, wx(c.x), 0.5, wz(c.y - 47)));
  g.add(box(0.36, 0.02, 0.12, mat(0xf1f3f5), wx(c.x) + 0.05, 0.455, wz(c.y - 28))); // 키보드
  g.add(box(0.14, 0.12, 0.14, mat(0xffffff), wx(c.x) - 0.85, 0.5, wz(c.y - 36))); // 머그컵
  // 의자
  const chairM = mat(T.chair);
  g.add(box(0.42, 0.06, 0.42, chairM, wx(c.x), 0.26, wz(c.y + 14)));
  g.add(box(0.42, 0.42, 0.06, chairM, wx(c.x), 0.48, wz(c.y + 26)));
  // 팀원 긴 책상
  const memberScreens = new Map<string, THREE.MeshStandardMaterial>();
  if (mems.length) {
    const span = (Math.min(mems.length, 4) - 1) * 52 + 50;
    g.add(box(span * S, 0.05, 0.36, deskM, wx(c.x), 0.36, wz(c.y + 46)));
    for (const sx of [-1, 1]) g.add(box(0.04, 0.34, 0.3, legM, wx(c.x) + sx * (span * S / 2 - 0.04), 0.17, wz(c.y + 46)));
    mems.slice(0, 4).forEach((m, k) => {
      const p = memberSeat(deskIdx, k, mems.length);
      const sm = mat(0x343a40);
      g.add(box(0.34, 0.22, 0.03, mat(0x2b2b28), wx(p.x), 0.5, wz(c.y + 40)));
      const s2 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), sm);
      s2.position.set(wx(p.x), 0.5, wz(c.y + 40) + 0.02);
      s2.rotation.y = 0;
      g.add(s2);
      memberScreens.set(m.id, sm);
    });
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.botId = botId; });
  return { group: g, screen, memberScreens, key: `${deskIdx}:${mems.map((m) => m.id).join(",")}` };
}

function disposeTree(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      const mm = m.material as THREE.Material | THREE.Material[];
      (Array.isArray(mm) ? mm : [mm]).forEach((q) => q.dispose());
    }
  });
}

export function Scene3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labelsHost = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  const [zoom, setZoom] = useState(1); // 화면에 보여 줄 배율 (진짜 값은 view)
  const view = useRef({ z: 1, x: 0, y: 0 }); // 배율과 화면을 끌어 옮긴 거리
  const api = useRef<{ zoomBy: (f: number) => void; reset: () => void } | null>(null);
  const sync = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setFallback(true);
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    const theme = officeTheme(latest.current.design, latest.current.kind);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.set(14, 15, 15);
    camera.lookAt(0, 0, 0.6);
    const hemi = new THREE.HemisphereLight(...theme.hemi);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(...theme.sun);
    sun.position.set(7, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 1, far: 50 });
    sun.shadow.bias = -0.0005;
    sun.shadow.radius = 4;
    scene.add(sun);

    const root = new THREE.Group();
    scene.add(root);
    buildOffice(root, theme);

    const chars = new Map<string, Char>();
    const memberChars = new Map<string, Char>();
    const pods = new Map<string, Pod>();
    const boss = makeChar(5, { boss: true });
    boss.group.position.set(wx(BOSS_SEAT.x), 0, wz(BOSS_SEAT.y));
    boss.group.rotation.y = Math.PI;
    boss.group.traverse((o) => (o.userData.boss = true));
    root.add(boss.group);

    // 이름표/말풍선(HTML)
    const labels = new Map<string, HTMLDivElement>();
    const label = (key: string, cls: string, text: string) => {
      let d = labels.get(key);
      if (!d) {
        d = document.createElement("div");
        labelsHost.current!.appendChild(d);
        labels.set(key, d);
      }
      if (d.className !== cls) d.className = cls;
      if (d.textContent !== text) d.textContent = text;
      d.dataset.seen = "1";
      return d;
    };

    const faceTowards = (c: Char, p: Pt) => { c.facing = Math.atan2(wx(p.x) - wx(c.pos.x), wz(p.y) - wz(c.pos.y)); };

    // 서버 상태가 바뀔 때마다: 캐릭터·책상 추가/제거, 목표 위치 갱신
    sync.current = () => {
      const { bots, members } = latest.current;
      const live = new Set<string>();
      for (const b of bots) {
        live.add(b.id);
        let c = chars.get(b.id);
        const target = targetOf(b, bots);
        if (!c) {
          c = makeChar(b.avatar, { system: b.is_system });
          c.group.traverse((o) => (o.userData.botId = b.id));
          const start = b.activity === "arriving" ? DOOR : target;
          c.pos = { ...start };
          c.path = b.activity === "arriving" ? pathBetween(DOOR, target) : [];
          c.target = target;
          c.gone = b.activity === "offline";
          chars.set(b.id, c);
          root.add(c.group);
        } else if (c.target.x !== target.x || c.target.y !== target.y) {
          if (c.gone) c.pos = { ...DOOR };
          c.path = pathBetween(c.pos, target);
          c.target = target;
          c.gone = false;
        }
      }
      for (const [id, c] of chars) if (!live.has(id)) { root.remove(c.group); disposeTree(c.group); chars.delete(id); }

      // 책상(팟) — 팀장 자리와 팀원 구성이 바뀌었을 때만 다시 만든다
      const deskBots = bots.filter((b) => !b.is_system);
      const want = new Set<string>();
      for (const b of deskBots) {
        const mems = members.filter((m) => m.manager_bot_id === b.id);
        const key = `${b.desk}:${mems.map((m) => m.id).join(",")}`;
        want.add(b.id);
        const old = pods.get(b.id);
        if (!old || old.key !== key) {
          if (old) { root.remove(old.group); disposeTree(old.group); }
          const pod = buildPod(theme, b.id, b.desk, mems);
          pods.set(b.id, pod);
          root.add(pod.group);
        }
      }
      for (const [id, p] of pods) if (!want.has(id)) { root.remove(p.group); disposeTree(p.group); pods.delete(id); }

      // 팀원(워커) 캐릭터는 자기 자리에 앉아 있다
      const wantM = new Set<string>();
      for (const b of deskBots) {
        const mems = members.filter((m) => m.manager_bot_id === b.id).slice(0, 4);
        mems.forEach((m, k) => {
          wantM.add(m.id);
          let c = memberChars.get(m.id);
          if (!c) {
            c = makeChar(m.avatar, { worker: true });
            c.group.traverse((o) => (o.userData.botId = b.id));
            memberChars.set(m.id, c);
            root.add(c.group);
          }
          const p = memberSeat(b.desk, k, mems.length);
          c.pos = p;
          c.facing = Math.PI;
          c.group.visible = b.activity !== "offline";
        });
      }
      for (const [id, c] of memberChars) if (!wantM.has(id)) { root.remove(c.group); disposeTree(c.group); memberChars.delete(id); }
    };
    sync.current();

    // 크기 맞추기
    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      const aspect = w / Math.max(h, 1);
      const viewW = (aspect < 1 ? 17 : 22.5) / view.current.z; // 세로 화면(휴대폰)에서는 조금 더 가까이
      const viewH = Math.max(viewW / aspect, 15.5 / view.current.z);
      const vw = viewH * aspect;
      // 사무실 밖으로 너무 멀리 끌고 가지 않게: 확대한 만큼만 움직일 수 있다
      const z = view.current.z, room = Math.max(0, z - 1);
      const lx = (vw * room) / 2, ly = (viewH * room) / 2;
      const x = (view.current.x = Math.max(-lx, Math.min(lx, view.current.x)));
      const y = (view.current.y = Math.max(-ly, Math.min(ly, view.current.y)));
      Object.assign(camera, { left: x - vw / 2, right: x + vw / 2, top: y + viewH / 2, bottom: y - viewH / 2 });
      camera.updateProjectionMatrix();
    };
    /** 배율 바꾸기: 가리킨 곳(at)이 그 자리에 그대로 있게 확대한다. at이 없으면 화면 가운데 기준 */
    const zoomTo = (z: number, at?: { x: number; y: number }) => {
      const next = Math.max(0.8, Math.min(5, z));
      const r = renderer.domElement.getBoundingClientRect();
      const nx = at ? ((at.x - r.left) / r.width) * 2 - 1 : 0, ny = at ? -((at.y - r.top) / r.height) * 2 + 1 : 0;
      const w0 = camera.right - camera.left, h0 = camera.top - camera.bottom, k = view.current.z / next;
      view.current.x += (nx * (w0 - w0 * k)) / 2;
      view.current.y += (ny * (h0 - h0 * k)) / 2;
      view.current.z = next;
      fit();
      setZoom(next);
    };
    api.current = {
      zoomBy: (f) => zoomTo(view.current.z * f),
      reset: () => { view.current = { z: 1, x: 0, y: 0 }; fit(); setZoom(1); },
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();

    // 클릭 → 봇 선택
    const ray = new THREE.Raycaster();
    let downAt: { x: number; y: number } | null = null;
    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(root.children, true).find((h) => h.object.userData.botId || h.object.userData.boss);
      return hit?.object.userData as { botId?: string; boss?: boolean } | undefined;
    };
    // 끌어서 옮기기(손가락 하나·마우스), 두 손가락으로 벌려서 확대. 랜딩의 작은 미리보기에서는 끈다
    const canMove = !latest.current.compact;
    const touches = new Map<number, { x: number; y: number }>();
    let moved = false;
    const spread = () => { const [a, b] = [...touches.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const onDown = (e: PointerEvent) => {
      if (!touches.size) { downAt = { x: e.clientX, y: e.clientY }; moved = false; } else moved = true;
      if (canMove) { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); renderer.domElement.setPointerCapture(e.pointerId); }
    };
    const onUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (e.type === "pointercancel" || moved || !downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return;
      const u = pick(e);
      if (u?.botId) latest.current.onSelect?.(u.botId);
      else if (u?.boss) latest.current.onBoss?.();
    };
    const onMove = (e: PointerEvent) => {
      const before = touches.get(e.pointerId);
      if (!before) { renderer.domElement.style.cursor = pick(e) ? "pointer" : canMove && view.current.z > 1 ? "grab" : "default"; return; }
      if (touches.size === 2) {
        const a = spread();
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const b = spread();
        pan(b.x - a.x, b.y - a.y);
        if (a.d > 0) zoomTo(view.current.z * (b.d / a.d), b);
        return;
      }
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) moved = true;
      if (moved) { renderer.domElement.style.cursor = "grabbing"; pan(e.clientX - before.x, e.clientY - before.y); }
    };
    const pan = (dx: number, dy: number) => {
      view.current.x -= (dx / el.clientWidth) * (camera.right - camera.left);
      view.current.y += (dy / el.clientHeight) * (camera.top - camera.bottom);
      fit();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomTo(view.current.z * Math.exp(-Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? 0.01 : 0.002)), { x: e.clientX, y: e.clientY });
    };
    if (canMove) {
      renderer.domElement.style.touchAction = "none";
      renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
      renderer.domElement.addEventListener("pointercancel", onUp);
    }
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointermove", onMove);

    // 매 프레임: 걷기·타이핑 애니메이션, 화면 켜짐, 이름표 위치
    const v = new THREE.Vector3();
    const clock = new THREE.Clock();
    let raf = 0;
    const loop = () => {
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      const { bots, sessions, selected, pendingApprovals, bossLabel, kind, compact } = latest.current;
      const running = new Set(sessions.map((s) => s.member_id));
      const busy = new Set(sessions.map((s) => s.manager_bot_id));
      const anyOn = bots.some((b) => b.activity !== "offline");
      // 퇴근하면 저녁 조명
      const night = bots.length > 0 && !anyOn;
      hemi.intensity += ((night ? 0.55 : 1.6) - hemi.intensity) * 0.05;
      sun.intensity += ((night ? 0.5 : 2.2) - sun.intensity) * 0.05;

      for (const l of labels.values()) l.dataset.seen = "";
      const project = (x: number, y: number, z: number) => {
        v.set(x, y, z).project(camera);
        return { sx: (v.x * 0.5 + 0.5) * el.clientWidth, sy: (-v.y * 0.5 + 0.5) * el.clientHeight };
      };
      const place = (d: HTMLDivElement, x: number, y: number, z: number) => {
        const { sx, sy } = project(x, y, z);
        d.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
      };

      for (const b of bots) {
        const c = chars.get(b.id);
        if (!c) continue;
        // 경로 따라 이동
        let walking = false;
        if (c.path.length) {
          walking = true;
          let budget = 210 * dt;
          while (budget > 0 && c.path.length) {
            const n = c.path[0];
            const d = Math.hypot(n.x - c.pos.x, n.y - c.pos.y);
            if (d > 0.01) faceTowards(c, n);
            if (d <= budget) { c.pos = n; c.path.shift(); budget -= d; }
            else { c.pos = { x: c.pos.x + ((n.x - c.pos.x) / d) * budget, y: c.pos.y + ((n.y - c.pos.y) / d) * budget }; budget = 0; }
          }
        } else {
          // 멈춰 있을 때 바라보는 방향
          if (b.activity === "meeting") faceTowards(c, { x: 160, y: 142 });
          else if (b.activity === "awaiting_approval") faceTowards(c, BOSS_SEAT);
          else if (b.activity === "visiting") { const tb = bots.find((x) => x.id === b.activity_target); const tc = tb && chars.get(tb.id); if (tc) faceTowards(c, tc.pos); }
          else if (b.is_system) c.facing = Math.PI;
          else if (b.activity !== "leaving" && b.activity !== "offline") c.facing = Math.PI;
        }
        const atDoor = Math.hypot(c.pos.x - DOOR.x, c.pos.y - DOOR.y) < 3;
        c.gone = (b.activity === "offline" || b.activity === "leaving") && atDoor && !walking;
        c.group.visible = !c.gone;
        c.group.position.set(wx(c.pos.x), 0, wz(c.pos.y));
        const dy = c.facing - c.group.rotation.y;
        c.group.rotation.y += Math.atan2(Math.sin(dy), Math.cos(dy)) * 0.2;
        const typing = !walking && b.activity === "working";
        c.legs[0].rotation.x = walking ? Math.sin(t * 12) * 0.7 : 0;
        c.legs[1].rotation.x = walking ? -Math.sin(t * 12) * 0.7 : 0;
        c.arms[0].rotation.x = walking ? -Math.sin(t * 12) * 0.6 : typing ? -1.1 + Math.sin(t * 22) * 0.18 : 0;
        c.arms[1].rotation.x = walking ? Math.sin(t * 12) * 0.6 : typing ? -1.1 - Math.sin(t * 22) * 0.18 : 0;
        c.body.position.y = walking ? Math.abs(Math.sin(t * 12)) * 0.04 : b.activity === "awaiting_approval" ? Math.abs(Math.sin(t * 5)) * 0.05 : 0;
        const sel = selected === b.id;
        c.group.scale.setScalar((c.worker ? 1.1 : 1.4) * (sel ? 1.12 : 1));

        if (c.group.visible) {
          const wxp = wx(c.pos.x), wzp = wz(c.pos.y);
          place(label(`n-${b.id}`, `lbl name ${sel ? "sel" : ""} ${b.is_system ? "sys" : ""}`, compact ? b.name : `${b.name}`), wxp, 1.6, wzp);
          if (b.activity === "awaiting_approval" && !walking) place(label(`b-${b.id}`, "lbl bang", "!"), wxp, 2.05, wzp);
          if ((b.activity === "meeting" || b.activity === "visiting") && !walking) place(label(`d-${b.id}`, "lbl talk", b.activity === "meeting" ? tx("회의 중") : b.activity_label?.startsWith("📣") ? tx("보고드려요") : tx("전달 중")), wxp, 2.05, wzp);
          if (b.activity === "working" && b.activity_label && !compact) {
            const cpt = b.is_system ? ATLAS_SEAT : podCenter(b.desk);
            place(label(`w-${b.id}`, "lbl task", b.activity_label), wx(cpt.x), 1.85, wz(cpt.y - 46));
          }
        }
      }
      // 책상 화면 켜짐
      for (const [botId, pod] of pods) {
        const b = bots.find((x) => x.id === botId);
        const on = !!b && (b.activity === "working" || busy.has(botId));
        pod.screen.emissive.setHex(on ? 0x5ad1ff : 0x000000);
        pod.screen.emissiveIntensity = on ? 0.9 + Math.sin(t * 4) * 0.25 : 0;
        pod.screen.color.setHex(on ? 0x9be7ff : 0x343a40);
        for (const [mid, sm] of pod.memberScreens) {
          const mon = running.has(mid);
          sm.emissive.setHex(mon ? 0x5ad1ff : 0x000000);
          sm.emissiveIntensity = mon ? 0.9 : 0;
          sm.color.setHex(mon ? 0x9be7ff : 0x343a40);
        }
        // (책상 앞 직책 명패는 비스듬한 시점에서 옆 책상 것처럼 보여 혼란스러워 뺐다. 직책은 오른쪽 목록·패널에 나온다.)
      }
      // 팀원: 일할 때 타이핑
      for (const [mid, c] of memberChars) {
        const typing = running.has(mid);
        c.group.position.set(wx(c.pos.x), 0, wz(c.pos.y));
        c.group.rotation.y = Math.PI;
        c.arms[0].rotation.x = typing ? -1.1 + Math.sin(t * 22) * 0.2 : 0;
        c.arms[1].rotation.x = typing ? -1.1 - Math.sin(t * 22) * 0.2 : 0;
      }
      // 대표 + 방 이름
      const w = WORDS[kind];
      const words = { meeting: w.meeting, hr: tx("인사·인프라실"), boss: w.bossRoom };
      place(label("me", "lbl name me", bossLabel ?? tx("{0} (나)", [w.boss])), wx(BOSS_SEAT.x), 1.6, wz(BOSS_SEAT.y));
      if (!compact) {
        place(label("r-m", "lbl room", words.meeting), wx(ROOMS.meeting.x + 60), 0.05, wz(ROOMS.meeting.y + ROOMS.meeting.h - 8));
        place(label("r-h", "lbl room", words.hr), wx(ROOMS.hr.x + 70), 0.05, wz(ROOMS.hr.y + ROOMS.hr.h - 8));
        place(label("r-b", "lbl room", `${words.boss}${pendingApprovals ? tx(" · 결재 {0}건", [pendingApprovals]) : ""}`), wx(ROOMS.boss.x + 80), 0.05, wz(ROOMS.boss.y + ROOMS.boss.h - 8));
        place(label("door", "lbl room", tx("입구")), wx(DOOR.x + 10), 0.05, wz(H) + 0.6);
      }
      if (pendingApprovals) place(label("b-me", "lbl bang", String(pendingApprovals)), wx(BOSS_SEAT.x), 2.05, wz(BOSS_SEAT.y));
      for (const [k, d] of labels) if (!d.dataset.seen) { d.remove(); labels.delete(k); }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.domElement.removeEventListener("pointercancel", onUp);
      api.current = null;
      disposeTree(scene);
      renderer.dispose();
      renderer.domElement.remove();
      for (const d of labels.values()) d.remove();
      sync.current = null;
    };
    // kind가 바뀌면 건물을 새로 짓는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.kind, props.design]);

  // 서버 상태가 바뀔 때마다 장면 갱신
  useEffect(() => { sync.current?.(); }, [props.bots, props.members]);

  if (fallback) return <Scene2D {...props} />;
  return (
    <div className="scene3d" style={{ height: props.height ?? "100%", background: officeTheme(props.design, props.kind).sky || undefined }}>
      <div ref={host} className="gl" />
      <div ref={labelsHost} className="labels" />
      {!props.compact && <ZoomBar zoom={zoom} onZoom={(f) => api.current?.zoomBy(f)} onReset={() => api.current?.reset()} full={props.full} onFull={props.onFull} />}
    </div>
  );
}
