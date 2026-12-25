import { trDeep } from "@/lib/i18n";
import type { Kind } from "@/lib/org/types";

/**
 * 오피스 디자인 (v2.2): 같은 자리 배치에 색, 바닥, 벽, 빛, 소품만 바꾼다.
 * 새 디자인을 더하려면 OFFICES 에 하나를 적고, 소품이 필요하면 decor.ts 에 같은 이름으로 만들면 된다.
 */
export type OfficeTheme = {
  id: string; name: string; desc: string;
  /** 바깥 땅, 바닥, 벽, 테두리, 바닥 줄, 방 바닥 3개, 책상, 다리, 의자, 러그, 소파, 입구 매트, 유리 칸막이 */
  ground: number; floor: number; wall: number; trim: number; line: number; meeting: number; hr: number; boss: number; desk: number; leg: number; chair: number; rug: number; sofa: number; mat: number; glass: number; leaf: number;
  floorStyle: "tile" | "plank" | "stone" | "glow" | "none"; wallStyle: "window" | "brick" | "paper" | "night" | "open" | "arch";
  /** 화면 뒤 배경 (CSS) */ sky: string;
  hemi: [number, number, number]; sun: [number, number]; dark?: boolean;
};
const BASE = { ground: 0xd9dde4, floor: 0xe9ebef, wall: 0xf7f8fa, trim: 0x2b3240, line: 0xdcdfe5, meeting: 0xd5deea, hr: 0xdde5e3, boss: 0xd3d9e6, desk: 0xc7a983, leg: 0x5f5a52, chair: 0x343a40, rug: 0x8d99ae, sofa: 0x495057, mat: 0x1240e0, glass: 0xffffff, leaf: 0x51a05a,
  floorStyle: "tile", wallStyle: "window", sky: "", hemi: [0xffffff, 0xc9ced8, 1.6], sun: [0xfff8ec, 2.1] } satisfies Omit<OfficeTheme, "id" | "name" | "desc">;
// 기본 디자인은 프로젝트 종류마다 색감만 살짝 다르다
const BY_KIND: Partial<Record<Kind, Partial<OfficeTheme>>> = {
  university: { ground: 0xd8dfd9, floor: 0xebeeeb, wall: 0xf8faf8, trim: 0x2d3f38, meeting: 0xd9dfe9, hr: 0xe4e2d8, boss: 0xd5dde0, desk: 0xbf9d74 },
  teamwork: { ground: 0xdcdee6, floor: 0xeeedf0, trim: 0x36324a, meeting: 0xdcdaec, boss: 0xdfdcea, desk: 0xcbb08e },
  studio: { ground: 0xe2dcdc, floor: 0xf0ecea, trim: 0x3d2f33, meeting: 0xecdcd9, boss: 0xe8dbd6, desk: 0xb9906a },
  community: { ground: 0xe2dfd4, floor: 0xf0eee6, trim: 0x3f3828, meeting: 0xebe4cf, boss: 0xe6dfcd, desk: 0xc4a072 },
  personal: { ground: 0xd8e0e2, floor: 0xebf0f0, trim: 0x2a3b40, meeting: 0xd3e4e6, boss: 0xd6e2e4, desk: 0xd0b48f },
};
const T = (id: string, name: string, desc: string, p: Partial<OfficeTheme> = {}): OfficeTheme => ({ ...BASE, id, name, desc, ...p });
export const OFFICES: OfficeTheme[] = trDeep([
  T("basic", "기본 사무실", "밝고 깔끔한 사무실이에요"),
  T("wood", "원목 라운지", "나무 바닥과 화분이 많은 따뜻한 곳", { ground: 0xd8c9b2, floor: 0xd9b98f, wall: 0xfaf3e6, trim: 0x6d4a2f, line: 0xc49f73, meeting: 0xe9d9bd, hr: 0xdfe3cc, boss: 0xe4cfb4, desk: 0x9a6a42, leg: 0x4d3626, chair: 0x5c7360, rug: 0xb6533c, sofa: 0x7a5a44, mat: 0x5c7360, leaf: 0x3f8a4b, floorStyle: "plank", sky: "linear-gradient(#fbf4e8, #eadcc4)", hemi: [0xfff6e6, 0xcbb595, 1.5], sun: [0xffe7bd, 2.3] }),
  T("loft", "벽돌 작업실", "붉은 벽돌과 검은 철제가 멋진 작업실", { ground: 0xa9a49e, floor: 0xbdb8b1, wall: 0xa4553f, trim: 0x23211f, line: 0xaaa59e, meeting: 0x8f979d, hr: 0xa09a8e, boss: 0x9b8d80, desk: 0x7d5636, leg: 0x1f1f1f, chair: 0x26282b, rug: 0x2f4858, sofa: 0x7a3f2a, mat: 0x23211f, glass: 0xdfe6ea, floorStyle: "stone", wallStyle: "brick", sky: "linear-gradient(#ded9d3, #bdb5ac)", hemi: [0xfff4e8, 0x8f8a84, 1.5], sun: [0xffdfb8, 2.2] }),
  T("garden", "숲속 정원", "잔디 위 나무 그늘에서 일해요", { ground: 0x8fbf73, floor: 0xa9d088, wall: 0x5f8f4a, trim: 0x6b4a2d, line: 0x9bc47a, meeting: 0xdccba6, hr: 0xd5d9b8, boss: 0xe0cfae, desk: 0xb98a5a, leg: 0x6b4a2d, chair: 0x8a5a34, rug: 0xe7c8d8, sofa: 0x6b4a2d, mat: 0xd9b26b, leaf: 0x3d8b45, floorStyle: "none", wallStyle: "open", sky: "linear-gradient(#cfeaf7, #eaf5dc)", hemi: [0xf3fbff, 0x9fc58a, 1.6], sun: [0xfff3cf, 2.5] }),
  T("night", "야경 사무실", "창밖으로 도시의 밤이 보여요", { ground: 0x1a2136, floor: 0x2b3450, wall: 0x232b45, trim: 0x0f1424, line: 0x35405f, meeting: 0x34406a, hr: 0x2f4657, boss: 0x40385f, desk: 0x5b6484, leg: 0x161b2c, chair: 0x6272a4, rug: 0x4c5fd5, sofa: 0x56618a, mat: 0x4c6fff, glass: 0x9db4ff, leaf: 0x3f9b7a, wallStyle: "night", sky: "linear-gradient(#0d1328, #27305a)", hemi: [0xcfdaff, 0x55618f, 2.6], sun: [0xdfe6ff, 1.7], dark: true }),
  T("space", "우주 정거장", "별을 보며 일하는 미래의 기지", { ground: 0x11152a, floor: 0xcfd6e6, wall: 0xe4e8f2, trim: 0x5b6bff, line: 0xa9b6dd, meeting: 0xb9c4ea, hr: 0xb4dbe0, boss: 0xd0c0ec, desk: 0xf2f4fa, leg: 0x8590b5, chair: 0x5b6bff, rug: 0x2a2f5a, sofa: 0x3a4270, mat: 0x35e0d0, glass: 0x9fe8ff, leaf: 0x39b88b, floorStyle: "glow", wallStyle: "arch", sky: "radial-gradient(circle at 78% 18%, #4a3a8a 0, transparent 34%), linear-gradient(#070a1c, #1a1f45)", hemi: [0xdfe6ff, 0x59639a, 1.6], sun: [0xffffff, 1.9], dark: true }),
  T("beach", "바닷가 오피스", "파도와 야자수가 있는 여름 사무실", { ground: 0x58b8d6, floor: 0xf2dfb6, wall: 0xffffff, trim: 0x2f8fb0, line: 0xe6cf9f, meeting: 0xffe9c9, hr: 0xd3f0ea, boss: 0xffd9c9, desk: 0xe9c48f, leg: 0xb58a57, chair: 0xff8a65, rug: 0x4ec3c7, sofa: 0xff8a65, mat: 0xffc94d, leaf: 0x3aa35c, floorStyle: "none", wallStyle: "open", sky: "linear-gradient(#bfe9fb, #fdf1d8)", hemi: [0xffffff, 0xe9d6ad, 1.6], sun: [0xfff2cc, 2.5] }),
  T("hanok", "한옥 사랑방", "나무 마루와 창호지 문이 있는 한옥", { ground: 0xcfc4ae, floor: 0xc79a63, wall: 0xf7f0df, trim: 0x4a2f1d, line: 0xab7d49, meeting: 0xe8dcc0, hr: 0xdcd9bd, boss: 0xe9d3b2, desk: 0x6b4226, leg: 0x3a2416, chair: 0x8c3b34, rug: 0x34586b, sofa: 0x8c3b34, mat: 0x7d8471, leaf: 0x4b7a42, floorStyle: "plank", wallStyle: "paper", sky: "linear-gradient(#f4eedf, #ddd0b6)", hemi: [0xfff7e8, 0xc3ad87, 1.5], sun: [0xffebc6, 2.2] }),
  T("candy", "파스텔 스튜디오", "분홍과 민트로 꾸민 아기자기한 곳", { ground: 0xf4dfe8, floor: 0xfff3f7, wall: 0xffe3ee, trim: 0xd9739a, line: 0xf7dbe6, meeting: 0xd8f3ea, hr: 0xe6e0fb, boss: 0xfff0c9, desk: 0xffffff, leg: 0xe0a3bb, chair: 0x86cfc0, rug: 0xb9a5ee, sofa: 0xf59ab8, mat: 0x86cfc0, leaf: 0x7cc79a, sky: "linear-gradient(#fff1f6, #e7f6f4)", hemi: [0xffffff, 0xf1d5e0, 1.7], sun: [0xfff4ec, 1.9] }),
  T("mono", "흑백 갤러리", "흰 벽과 검은 가구의 단정한 전시장", { ground: 0xd6d6d6, floor: 0xf4f4f4, wall: 0xffffff, trim: 0x111111, line: 0xe4e4e4, meeting: 0xe6e6e6, hr: 0xededed, boss: 0xdedede, desk: 0x1c1c1c, leg: 0x1c1c1c, chair: 0x444444, rug: 0x2a2a2a, sofa: 0x1c1c1c, mat: 0x111111, leaf: 0x5d7f63, sky: "linear-gradient(#ffffff, #e2e2e2)", hemi: [0xffffff, 0xd0d0d0, 1.6], sun: [0xffffff, 2.0] }),
] as OfficeTheme[]);
export function officeTheme(id: string | null | undefined, kind: Kind): OfficeTheme {
  const t = OFFICES.find((x) => x.id === id) ?? OFFICES[0];
  return t.id === "basic" ? { ...t, ...(BY_KIND[kind] ?? {}) } : t;
}
export const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
