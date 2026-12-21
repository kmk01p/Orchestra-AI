/**
 * 팀원 모습 (v1.4). DB의 avatar 숫자 하나에 모두 담는다 → 화면 곳곳의 <Avatar n> 을 고치지 않아도 된다.
 * - 0~999: 예전처럼 번호별 기본 모습
 * - 1000 이상: 대표가 고른 모습 (옷·머리색·피부·머리 모양·소품)
 * - 음수: 사진 (-n = 사진 번호, /api/avatars/n 에서 받아 온다)
 */
// 사무실에 어울리는 차분한 옷 색과 자연스러운 머리색 (v1.6). 번호 순서는 그대로라 예전에 고른 모습도 같은 번호의 새 색으로 보인다
export const SHIRTS = ["#2f3e5c", "#5b7fa6", "#4f6f64", "#8a4b52", "#4a4e69", "#b08d62", "#3f7276", "#6b7280", "#8fa7bf", "#7a7f5c", "#5d4a66", "#c8b79c"];
export const HAIR = ["#2b2b28", "#5a3a26", "#7b4a2b", "#495057", "#6b3a2e", "#343a40", "#8a6238", "#4b3225", "#1c1c1c", "#3b3a44", "#b99a6b", "#868e96"];
export const SKIN = ["#ffd8b5", "#f1c27d", "#e0ac69", "#ffdbac", "#c68642", "#ffe0bd", "#8d5524"];
export const STYLES = ["짧은 머리", "가르마 머리", "긴 머리", "민머리"] as const;
export const EXTRAS = ["없음", "안경", "사원증", "헤드셋"] as const;
/** 재킷 안 옷: 짝수 번호는 셔츠와 넥타이, 홀수 번호는 편한 셔츠 */
export const TIES = ["#b3423a", "#e2b04a", "#2f6f8f", "#d8c3a5", "#b98b2f", "#24405e"];
export const hasTie = (shirt: number) => shirt % 2 === 0;
export const tieOf = (shirt: number) => TIES[(shirt / 2) % TIES.length];

export type Look = { shirt: number; hair: number; skin: number; style: number; extra: number };
const N = [SHIRTS.length, HAIR.length, SKIN.length, STYLES.length, EXTRAS.length];
export const LOOK_BASE = 1000;

/** 예전 번호(0~11)를 모습으로: 기존 그림과 같게 */
export function defaultLook(n: number): Look {
  const i = ((n % 12) + 12) % 12;
  return { shirt: i, hair: i === 10 ? 0 : i, skin: i % 6, style: i % 3, extra: 0 };
}
export function decodeLook(n: number): Look {
  if (n < LOOK_BASE) return defaultLook(n);
  let v = n - LOOK_BASE;
  const [shirt, hair, skin, style, extra] = N.map((k) => { const x = v % k; v = Math.floor(v / k); return x; });
  return { shirt, hair, skin, style, extra };
}
export function encodeLook(l: Look): number {
  const parts = [l.shirt, l.hair, l.skin, l.style, l.extra];
  let v = 0, mul = 1;
  parts.forEach((p, k) => { v += (((p % N[k]) + N[k]) % N[k]) * mul; mul *= N[k]; });
  return LOOK_BASE + v;
}
export const MAX_LOOK = LOOK_BASE + N.reduce((a, b) => a * b, 1) - 1;
export const isPhoto = (n: number) => n < 0;
