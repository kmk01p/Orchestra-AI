/**
 * 팀원 모습 (v1.4). DB의 avatar 숫자 하나에 모두 담는다 → 화면 곳곳의 <Avatar n> 을 고치지 않아도 된다.
 * - 0~999: 예전처럼 번호별 기본 모습
 * - 1000 이상: 대표가 고른 모습 (옷·머리색·피부·머리 모양·소품)
 * - 음수: 사진 (-n = 사진 번호, /api/avatars/n 에서 받아 온다)
 */
export const SHIRTS = ["#ffd43b", "#74c0fc", "#8ce99a", "#ffa8a8", "#b197fc", "#ffc078", "#63e6be", "#f783ac", "#a5d8ff", "#d8f5a2", "#e599f7", "#ffe066"];
export const HAIR = ["#2b2b28", "#7a4b2a", "#e8590c", "#495057", "#c92a2a", "#343a40", "#f08c00", "#5c3d2e", "#1c1c1c", "#845ef7", "#ffd8a8", "#868e96"];
export const SKIN = ["#ffd8b5", "#f1c27d", "#e0ac69", "#ffdbac", "#c68642", "#ffe0bd", "#8d5524"];
export const STYLES = ["짧은 머리", "삐죽 머리", "긴 머리", "민머리"] as const;
export const EXTRAS = ["없음", "안경", "모자", "헤드셋"] as const;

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
