import * as THREE from "three";
import type { OfficeTheme } from "./themes";
import { DOOR, H, W } from "./Scene";

/** 디자인마다 다른 벽과 소품. 모두 코드로 만든 단순 도형이라 그림 파일이 없다. 책상과 길을 가리지 않는 자리에만 둔다 */
export type Kit = { root: THREE.Group; T: OfficeTheme; S: number; wx: (x: number) => number; wz: (y: number) => number; mat: (c: number | string, e?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  box: (w: number, h: number, d: number, m: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh; plant: (x: number, y: number, s?: number) => void };
const seeded = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

export function buildFloor({ root, T, S, wx, wz, mat, box }: Kit) {
  const m = mat(T.line);
  if (T.floorStyle === "tile") for (let x = 1; x < 20; x++) root.add(box(0.012, 0.002, H * S, m, wx(x * 50), 0.001, 0));
  if (T.floorStyle === "plank") {
    for (let y = 1; y < 25; y++) root.add(box(W * S, 0.002, 0.014, m, 0, 0.001, wz(y * 25)));
    for (let k = 0; k < 60; k++) root.add(box(0.014, 0.002, 0.48, m, wx(30 + seeded(k) * 940), 0.001, wz(Math.floor(seeded(k + 99) * 24) * 25 + 12)));
  }
  if (T.floorStyle === "stone") { for (let x = 1; x < 7; x++) root.add(box(0.02, 0.002, H * S, m, wx(x * 143), 0.001, 0)); for (let y = 1; y < 5; y++) root.add(box(W * S, 0.002, 0.02, m, 0, 0.001, wz(y * 124))); }
  if (T.floorStyle === "glow") {
    for (let x = 1; x < 10; x++) root.add(box(0.012, 0.002, H * S, m, wx(x * 100), 0.001, 0));
    const g = mat(T.mat, { emissive: T.mat, emissiveIntensity: 0.9 });
    for (const y of [240, 438]) root.add(box(W * S - 0.6, 0.012, 0.05, g, 0, 0.006, wz(y)));
  }
}

export function buildWalls({ root, T, S, wx, wz, mat, box }: Kit) {
  const back = wz(0) - 0.2, left = wx(0) - 0.2, wallM = mat(T.wall), trim = mat(T.trim);
  if (T.wallStyle === "open") return; // 정원, 바닷가: 벽 대신 소품이 둘러싼다
  const h = 1.4;
  root.add(box(W * S + 0.4, h, 0.14, wallM, 0, h / 2, back), box(0.14, h, H * S + 0.4, wallM, left, h / 2, 0));
  root.add(box(W * S + 0.4, 0.06, 0.18, trim, 0, h + 0.02, back), box(0.18, 0.06, H * S + 0.4, trim, left, h + 0.02, 0));
  const pane = (w: number, hh: number, m: THREE.Material, x: number, y: number) => root.add(box(w, hh, 0.02, m, x, y, back + 0.08));
  const side = (d: number, hh: number, m: THREE.Material, z: number, y: number) => root.add(box(0.02, hh, d, m, left + 0.08, y, z));
  const sky = mat(0xbfe3f5, { emissive: 0x2a5d73, emissiveIntensity: 0.15 });
  if (T.wallStyle === "window") { for (let k = 0; k < 7; k++) pane(1.4, 0.6, sky, wx(80 + k * 140), 0.85); for (let k = 0; k < 3; k++) side(1.6, 0.6, sky, wz(130 + k * 170), 0.85); }
  if (T.wallStyle === "brick") {
    const mortar = mat(0xc98d78);
    for (let r = 1; r < 9; r++) { pane(W * S + 0.3, 0.012, mortar, 0, r * 0.155); side(H * S + 0.3, 0.012, mortar, 0, r * 0.155); }
    for (let r = 0; r < 9; r++) for (let k = 0; k < 24; k++) pane(0.012, 0.15, mortar, wx(20 + k * 42 + (r % 2) * 21), 0.078 + r * 0.155);
    for (let k = 0; k < 4; k++) { const x = wx(130 + k * 245); pane(1.7, 0.8, trim, x, 0.8); for (let c = 0; c < 4; c++) for (let r = 0; r < 2; r++) { const g = box(0.37, 0.34, 0.02, sky, x - 0.6 + c * 0.4, 0.61 + r * 0.38, back + 0.1); root.add(g); } }
  }
  if (T.wallStyle === "paper") { // 창호지 문살
    const paper = mat(0xfffaf0, { emissive: 0xffe8bd, emissiveIntensity: 0.25 });
    for (let k = 0; k < 9; k++) { const x = wx(65 + k * 109); pane(1.7, 1.05, trim, x, 0.68); root.add(box(1.6, 0.95, 0.02, paper, x, 0.68, back + 0.095)); for (let c = 0; c < 5; c++) root.add(box(0.02, 0.95, 0.02, trim, x - 0.54 + c * 0.27, 0.68, back + 0.11)); for (const y of [0.45, 0.68, 0.91]) root.add(box(1.6, 0.02, 0.02, trim, x, y, back + 0.11)); }
    for (let k = 0; k < 6; k++) root.add(box(0.16, 1.7, 0.16, trim, left, 0.85, wz(10 + k * 120)));
    const tile = mat(0x4c5359); for (let k = 0; k < 40; k++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.62, 8, 1, false, 0, Math.PI), tile); r.rotation.set(Math.PI / 2 - 0.35, 0, Math.PI / 2); r.position.set(wx(12 + k * 25), 1.56, back - 0.05); r.castShadow = true; root.add(r); }
  }
  if (T.wallStyle === "night") { // 도시의 밤: 어두운 창에 불 켜진 건물
    const dark = mat(0x111a33, { emissive: 0x0b1230, emissiveIntensity: 0.6 }), lit = [0xffd98a, 0x9fd0ff, 0xffb36b].map((c) => mat(c, { emissive: c, emissiveIntensity: 0.9 })), tower = [0x2a3761, 0x334273, 0x222d52].map((c) => mat(c));
    pane(W * S - 0.2, 1.1, dark, 0, 0.78);
    for (let k = 0; k < 30; k++) { const hh = 0.3 + seeded(k) * 0.65, x = wx(18 + k * 33.2); root.add(box(0.5, hh, 0.02, tower[k % 3], x, 0.24 + hh / 2, back + 0.1)); for (let w = 0; w < 5; w++) if (seeded(k * 7 + w) > 0.35) root.add(box(0.07, 0.05, 0.02, lit[(k + w) % 3], x - 0.15 + (w % 3) * 0.15, 0.32 + Math.floor(w / 3) * 0.13 + seeded(k + w) * Math.max(0, hh - 0.3), back + 0.115)); }
    side(H * S - 0.4, 1.1, dark, 0, 0.78);
  }
  if (T.wallStyle === "arch") { // 우주선 창
    const space = mat(0x0a0f2c, { emissive: 0x070b22, emissiveIntensity: 1 }), star = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 });
    for (let k = 0; k < 6; k++) { const x = wx(95 + k * 162); const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.05, 32), trim); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.75, back + 0.08); const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.06, 32), space); hole.rotation.x = Math.PI / 2; hole.position.set(x, 0.75, back + 0.09); root.add(ring, hole);
      for (let s = 0; s < 7; s++) root.add(box(0.025, 0.025, 0.01, star, x - 0.36 + seeded(k * 9 + s) * 0.72, 0.45 + seeded(k * 5 + s + 40) * 0.6, back + 0.125)); }
    const planet = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), mat(0xf2a65a)); planet.scale.z = 0.25; planet.position.set(wx(419), 0.72, back + 0.12); root.add(planet);
    side(H * S - 0.4, 0.5, space, 0, 0.85);
  }
}

export function buildDecor(k: Kit) {
  const { root, T, wx, wz, mat, box, plant } = k;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o); return o; };
  const lamp = (x: number, y: number, c: number, h = 1.5) => { // 스탠드 조명
    mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 16), mat(T.trim), wx(x), 0.02, wz(y)); mesh(new THREE.CylinderGeometry(0.018, 0.018, h, 8), mat(T.trim), wx(x), h / 2, wz(y));
    mesh(new THREE.ConeGeometry(0.2, 0.22, 16, 1, true), mat(c, { emissive: c, emissiveIntensity: 0.7, side: THREE.DoubleSide }), wx(x), h, wz(y));
  };
  const tree = (x: number, z: number, s: number, c = T.leaf) => { mesh(new THREE.CylinderGeometry(0.07 * s, 0.11 * s, 0.9 * s, 8), mat(0x7a5434), x, 0.45 * s, z); for (const [ox, oy, oz, r] of [[0, 1.25, 0, 0.5], [0.3, 1.0, 0.1, 0.34], [-0.28, 1.05, -0.08, 0.36]]) { const l = mesh(new THREE.IcosahedronGeometry(r * s, 1), mat(c, { flatShading: true }), x + ox * s, oy * s, z + oz * s); l.rotation.y = x; } };
  const frame = (x: number, w: number, h: number, c: number) => { root.add(box(w + 0.08, h + 0.08, 0.02, mat(T.trim), wx(x), 0.8, wz(0) - 0.11), box(w, h, 0.02, mat(c), wx(x), 0.8, wz(0) - 0.095)); };
  switch (T.id) {
    case "wood": plant(20, 300, 1.2); plant(20, 455, 1.1); plant(580, 235, 0.9); plant(980, 430, 1.1); lamp(680, 232, 0xffd9a0); lamp(312, 60, 0xffd9a0); break;
    case "loft": {
      for (let i = 0; i < 5; i++) { const x = wx(110 + i * 195); mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), mat(0x111111), x, 1.95, wz(250)); mesh(new THREE.SphereGeometry(0.08, 14, 10), mat(0xffd27a, { emissive: 0xffb84d, emissiveIntensity: 1 }), x, 1.66, wz(250)); }
      root.add(box(16, 0.05, 0.05, mat(0x1c1c1c), wx(500), 2.2, wz(250)));
      for (const [x, c] of [[600, 0xc98b4a], [622, 0xb77a3d]] as const) root.add(box(0.36, 0.36, 0.36, mat(c), wx(x), 0.18, wz(200))); root.add(box(0.34, 0.34, 0.34, mat(0xd29a5a), wx(611), 0.53, wz(200))); break;
    }
    case "garden": {
      const x0 = wx(0) - 1.1, z0 = wz(0) - 1.0;
      for (let i = 0; i < 12; i++) tree(x0 + i * 1.95 + seeded(i) * 0.5, z0 - seeded(i + 5) * 0.6, 1.1 + seeded(i + 9) * 0.5, [0x3d8b45, 0x57a24f, 0x2f7a48][i % 3]);
      for (let i = 0; i < 6; i++) tree(x0 - seeded(i) * 0.5, z0 + 2 + i * 1.95, 1 + seeded(i + 3) * 0.4, [0x57a24f, 0x3d8b45][i % 2]);
      for (let i = 0; i < 46; i++) { const c = [0xffffff, 0xffd84d, 0xff8fb1, 0xb79bff][i % 4], side = i % 2, x = side ? wx(1000) + 0.35 + seeded(i) * 1 : wx(seeded(i + 1) * 1000), z = side ? wz(seeded(i + 2) * 600) : wz(H) + 0.45 + seeded(i) * 0.9; if (Math.abs(x - wx(DOOR.x + 10)) < 1 && !side) continue; mesh(new THREE.SphereGeometry(0.055, 8, 6), mat(c), x, 0.0, z); }
      for (let i = 0; i < 9; i++) mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.03, 9), mat(0xcfc8b8), wx(70 + i * 105 + seeded(i) * 20), 0.012, wz(243 + (i % 2) * 14)); break;
    }
    case "night": for (const x of [315, 580, 680]) lamp(x, 232, 0xffc56b, 1.3); lamp(980, 430, 0xffc56b); lamp(16, 430, 0x8fa8ff); break;
    case "space": {
      for (let i = 0; i < 90; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.02 + seeded(i) * 0.03, 6, 5), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 })); const s = i % 2; o.position.set(s ? wx(1000) + 0.6 + seeded(i + 1) * 2 : -12.5 + seeded(i + 1) * 25, -0.12, s ? -8 + seeded(i + 2) * 16 : wz(H) + 0.6 + seeded(i + 2) * 2); root.add(o); }
      for (const x of [600, 650]) { mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 20), mat(0x9fe8ff, { transparent: true, opacity: 0.5, emissive: 0x35e0d0, emissiveIntensity: 0.4 }), wx(x), 0.5, wz(120)); mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.1, 20), mat(T.trim), wx(x), 0.05, wz(120)); mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 20), mat(T.trim), wx(x), 1.0, wz(120)); }
      const dish = mesh(new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, 0.9), mat(0xffffff, { side: THREE.DoubleSide }), wx(1000) + 1.1, 0.7, wz(80)); dish.rotation.set(2.4, 0, 0.5); mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.7, 8), mat(0x8590b5), wx(1000) + 1.1, 0.3, wz(80)); break;
    }
    case "beach": {
      const palm = (x: number, z: number, s: number) => { for (let i = 0; i < 5; i++) mesh(new THREE.CylinderGeometry(0.07 * s, 0.085 * s, 0.4 * s, 8), mat(0xa9794b), x + i * i * 0.018 * s, (0.2 + i * 0.36) * s, z); const tx0 = x + 0.4 * s, ty = 1.85 * s; for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, l = mesh(new THREE.ConeGeometry(0.13 * s, 1.05 * s, 4), mat(0x3aa35c, { flatShading: true }), tx0 + Math.cos(a) * 0.45 * s, ty - 0.12 * s, z + Math.sin(a) * 0.45 * s); l.scale.z = 0.35; l.rotation.set(0, 0, 0); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), -0.35, Math.sin(a)).normalize()); } };
      for (let i = 0; i < 7; i++) palm(wx(20 + i * 160), wz(0) - 0.55 - seeded(i) * 0.4, 0.95 + seeded(i + 2) * 0.35);
      for (let i = 0; i < 4; i++) palm(wx(0) - 0.7, wz(110 + i * 150), 0.9 + seeded(i) * 0.3);
      const foam = mat(0xeafaff); for (let i = 0; i < 26; i++) { const s = i % 2; root.add(box(0.5 + seeded(i) * 0.6, 0.012, 0.06, foam, s ? wx(1000) + 0.7 + seeded(i) * 1.4 : wx(seeded(i + 3) * 1000), -0.14, s ? wz(seeded(i + 4) * 620) : wz(H) + 0.6 + seeded(i + 5) * 1.4)); }
      const stripes = [0xff6f61, 0xffffff]; for (const [x, y] of [[610, 120], [655, 190]]) { for (let i = 0; i < 8; i++) mesh(new THREE.ConeGeometry(0.62, 0.26, 3, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4), mat(stripes[i % 2], { side: THREE.DoubleSide }), wx(x), 1.3, wz(y)); mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 8), mat(0xffffff), wx(x), 0.65, wz(y)); }
      const ball = mesh(new THREE.SphereGeometry(0.16, 16, 12), mat(0xff6f61), wx(590), 0.16, wz(210)); ball.scale.setScalar(1); break;
    }
    case "hanok": {
      const jar = (x: number, y: number, s: number) => { const j = mesh(new THREE.SphereGeometry(0.24 * s, 18, 12), mat(0x5a3a28), wx(x), 0.22 * s, wz(y)); j.scale.y = 1.05; mesh(new THREE.CylinderGeometry(0.15 * s, 0.17 * s, 0.05, 16), mat(0x3f281b), wx(x), 0.47 * s, wz(y)); };
      jar(600, 95, 1.1); jar(628, 110, 0.85); jar(612, 128, 0.75);
      for (const [x, y] of [[316, 232], [690, 232]]) { mesh(new THREE.BoxGeometry(0.28, 0.4, 0.28), mat(0xfff1cf, { emissive: 0xffc861, emissiveIntensity: 0.6 }), wx(x), 0.3, wz(y)); root.add(box(0.32, 0.05, 0.32, mat(T.trim), wx(x), 0.52, wz(y)), box(0.32, 0.08, 0.32, mat(T.trim), wx(x), 0.06, wz(y))); }
      tree(wx(1000) + 0.9, wz(120), 1.1, 0x4b7a42); tree(wx(1000) + 1.1, wz(420), 0.9, 0x5d8a4d); break;
    }
    case "candy": {
      const cols = [0xf59ab8, 0x86cfc0, 0xffd56b, 0xb9a5ee];
      for (let i = 0; i < 26; i++) { const fl = mesh(new THREE.ConeGeometry(0.1, 0.18, 3), mat(cols[i % 4]), wx(20 + i * 38.5), 1.34 - Math.sin((i % 7) / 6 * Math.PI) * 0.16, wz(0) - 0.08); fl.rotation.set(Math.PI, 0, 0); fl.scale.z = 0.2; }
      for (const [i, [x, y]] of [[600, 120], [640, 150], [606, 178]].entries()) { mesh(new THREE.SphereGeometry(0.2, 18, 14), mat(cols[i]), wx(x), 1.25 + i * 0.12, wz(y)); mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.1, 5), mat(0xcccccc), wx(x), 0.55, wz(y)); } break;
    }
    case "mono": frame(310, 0.01, 0.01, 0x111111); for (const [i, x] of [590, 645].entries()) frame(x, 0.7, 0.8, [0x111111, 0xd94f3d][i]);
      { const s = mesh(new THREE.TorusKnotGeometry(0.22, 0.07, 80, 12), mat(0x111111, { roughness: 0.35 }), wx(622), 0.95, wz(150)); s.castShadow = true; root.add(box(0.45, 0.6, 0.45, mat(0xffffff), wx(622), 0.3, wz(150))); } break;
    default: break;
  }
}
