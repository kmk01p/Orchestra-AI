import { decodeLook, defaultLook, HAIR, hasTie, isPhoto, SHIRTS, SKIN, tieOf } from "@/lib/avatar-look";

// 봇 아바타 (SVG): 재킷·셔츠를 입은 회사원. avatar 번호에 옷·머리·피부색·머리 모양·소품이 담겨 있다 (lib/avatar-look.ts). 음수면 올린 사진.
const LINE = "#2a2f3a";
const HAIR_PATHS = [
  "M18.6 25 Q17 10.5 30 10.5 Q43 10.5 41.4 25 Q40.6 19.5 37 17.6 Q30 19.6 23 17.6 Q19.4 19.5 18.6 25 Z",
  "M18.6 26 Q16.6 10 31 10 Q43.6 10.4 41.4 26 Q41 20.4 37.6 18.6 Q30 18.4 25.4 14.8 Q22.6 20 18.6 26 Z",
  "M18.4 27 Q16.4 10 30 10 Q43.6 10 41.6 27 Q40.4 19 30 16.2 Q19.6 19 18.4 27 Z",
];
const shade = (hex: string, k: number) => "#" + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, "0")).join("");

/** 어깨·재킷·셔츠·넥타이 */
function Suit({ jacket, tie, badge }: { jacket: string; tie: string | null; badge?: boolean }) {
  return (
    <>
      <path d="M8.5 67 Q9 50.5 20 47.2 L26 44.5 H34 L40 47.2 Q51 50.5 51.5 67 Z" fill={jacket} />
      <path d="M25 44.6 L30 64 L35 44.6 Z" fill="#fff" />
      {tie ? <path d="M28.3 47.4 H31.7 L31 50.4 L32.5 59 L30 63.2 L27.5 59 L29 50.4 Z" fill={tie} /> : <path d="M30 49 V63" stroke="#cfd6e0" strokeWidth="1" />}
      <path d="M24.6 44.8 L20.4 50.6 L23.6 53.2 L22.6 55 L30 66 L26 50 Z" fill={shade(jacket, 0.78)} />
      <path d="M35.4 44.8 L39.6 50.6 L36.4 53.2 L37.4 55 L30 66 L34 50 Z" fill={shade(jacket, 0.78)} />
      <path d="M25.4 43.6 L30 48.4 L26.4 51 L23.8 45.4 Z M34.6 43.6 L30 48.4 L33.6 51 L36.2 45.4 Z" fill="#f4f6fa" stroke="#d5dbe5" strokeWidth=".6" />
      <path d="M16 67 V59 M44 67 V59" stroke={shade(jacket, 0.7)} strokeWidth="1.3" strokeLinecap="round" />
      {badge && <><path d="M23.6 46.5 L28 58 M36.4 46.5 L32 58" stroke="#1240e0" strokeWidth="1.5" fill="none" /><rect x="25.5" y="57" width="9" height="9.4" rx="1.4" fill="#fff" stroke="#1240e0" strokeWidth="1.1" /><circle cx="30" cy="60.4" r="1.5" fill="#9aa7bb" /><path d="M27.6 64 H32.4" stroke="#9aa7bb" strokeWidth="1" /></>}
    </>
  );
}

/** talk: 화상통화에서 입을 움직인다 (true=말하는 중, false=듣는 중). 비우면 평소의 멈춘 그림 */
export function Avatar({ n = 0, system = false, worker = false, talk }: { n?: number; system?: boolean; worker?: boolean; talk?: boolean }) {
  const photo = isPhoto(n);
  const l = photo ? defaultLook(-n) : decodeLook(n);
  const jacket = system ? "#1b1f2a" : SHIRTS[l.shirt];
  const tie = system ? "#1240e0" : hasTie(l.shirt) ? tieOf(l.shirt) : null;
  const ground = <ellipse cx="30" cy="68" rx="20" ry="2.8" fill="rgba(15,17,21,.10)" />;
  if (photo) {
    return (
      <svg viewBox="0 0 60 72" aria-hidden="true">
        {ground}
        <Suit jacket={jacket} tie={tie} />
        <defs><clipPath id={`ph${-n}`}><circle cx="30" cy="28" r="16" /></clipPath></defs>
        <image href={`/api/avatars/${-n}`} x="14" y="12" width="32" height="32" clipPath={`url(#ph${-n})`} preserveAspectRatio="xMidYMid slice" />
        <circle cx="30" cy="28" r="16" fill="none" stroke="#fff" strokeWidth="2" />
      </svg>
    );
  }
  const hair = HAIR[l.hair];
  const skin = SKIN[l.skin];
  const headset = worker || l.extra === 3;
  return (
    <svg viewBox="0 0 60 72" aria-hidden="true">
      {ground}
      {l.style === 2 && <path d="M18.6 22 Q13.8 39 18.4 49 Q30 53 41.6 49 Q46.2 39 41.4 22 Z" fill={shade(hair, 0.85)} />}
      <path d="M25.8 36 H34.2 V45 Q30 49.4 25.8 45 Z" fill={shade(skin, 0.88)} />
      <Suit jacket={jacket} tie={tie} badge={l.extra === 2} />
      <circle cx="18.6" cy="27.6" r="2.3" fill={shade(skin, 0.93)} /><circle cx="41.4" cy="27.6" r="2.3" fill={shade(skin, 0.93)} />
      <path d="M18.8 24 Q18.8 12.5 30 12.5 Q41.2 12.5 41.2 24 Q41.2 33 36.4 37.4 Q30 42 23.6 37.4 Q18.8 33 18.8 24 Z" fill={skin} />
      {l.style < 3 && <path d={HAIR_PATHS[l.style]} fill={hair} />}
      <path d="M23 24.2 Q25.2 22.9 27.2 24 M32.8 24 Q34.8 22.9 37 24.2" stroke={l.style === 3 ? LINE : shade(hair, 0.8)} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <g className={talk === undefined ? undefined : "av-eyes"}><ellipse cx="25.3" cy="27.6" rx="1.35" ry="1.65" fill={LINE} /><ellipse cx="34.7" cy="27.6" rx="1.35" ry="1.65" fill={LINE} /></g>
      <path d="M30 28.6 L29.2 31.2 H30.6" stroke={shade(skin, 0.75)} strokeWidth="1" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {talk ? <ellipse className="av-mouth" cx="30" cy="34.9" rx="3" ry="2" fill="#7a2f28" /> : <path d="M26.8 34.3 Q30 36.7 33.2 34.3" stroke="#8c4a3c" strokeWidth="1.4" fill="none" strokeLinecap="round" />}
      {l.extra === 1 && <g fill="rgba(255,255,255,.25)" stroke={LINE} strokeWidth="1.2"><rect x="21.2" y="24.9" width="7.6" height="5.6" rx="2" /><rect x="31.2" y="24.9" width="7.6" height="5.6" rx="2" /><path d="M28.8 27 H31.2 M21.2 26.6 L18.8 26 M38.8 26.6 L41.2 26" /></g>}
      {headset && <><path d="M17.8 26 Q17.2 9 30 9 Q42.8 9 42.2 26" stroke={LINE} strokeWidth="1.9" fill="none" /><rect x="15.4" y="24" width="4.6" height="8" rx="2.2" fill={LINE} /><rect x="40" y="24" width="4.6" height="8" rx="2.2" fill={LINE} /><path d="M17.8 32 Q18.4 37.4 25 37.2" stroke={LINE} strokeWidth="1.3" fill="none" strokeLinecap="round" /></>}
    </svg>
  );
}

export function ShopIcon() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <rect x="18" y="50" width="84" height="56" rx="6" fill="#fff" stroke="#141414" strokeWidth="4" />
      <path d="M12 50 L24 20 H96 L108 50 Z" fill="#ffe600" stroke="#141414" strokeWidth="4" strokeLinejoin="round" />
      <path d="M12 50 q12 14 24 0 q12 14 24 0 q12 14 24 0 q12 14 24 0" fill="#fff" stroke="#141414" strokeWidth="4" />
      <rect x="48" y="72" width="24" height="34" fill="#d8d8d4" stroke="#141414" strokeWidth="4" />
      <rect x="26" y="68" width="16" height="16" fill="#a5d8ff" stroke="#141414" strokeWidth="3" />
      <rect x="78" y="68" width="16" height="16" fill="#a5d8ff" stroke="#141414" strokeWidth="3" />
    </svg>
  );
}

export function SchoolIcon() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path d="M60 10 L104 40 H16 Z" fill="#ffe600" stroke="#141414" strokeWidth="4" strokeLinejoin="round" />
      <rect x="20" y="40" width="80" height="66" fill="#fff" stroke="#141414" strokeWidth="4" />
      <circle cx="60" cy="30" r="6" fill="#fff" stroke="#141414" strokeWidth="3" />
      <rect x="50" y="78" width="20" height="28" fill="#d8d8d4" stroke="#141414" strokeWidth="4" />
      {[28, 76].map((x) => <rect key={x} x={x} y="52" width="16" height="16" fill="#a5d8ff" stroke="#141414" strokeWidth="3" />)}
      {[28, 78].map((x) => <rect key={x} x={x} y="80" width="14" height="14" fill="#a5d8ff" stroke="#141414" strokeWidth="3" />)}
    </svg>
  );
}
