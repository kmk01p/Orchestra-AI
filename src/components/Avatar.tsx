import { decodeLook, HAIR, isPhoto, SHIRTS, SKIN } from "@/lib/avatar-look";

// 봇 아바타 (SVG). avatar 번호에 옷·머리·피부색·머리 모양·소품이 담겨 있다 (lib/avatar-look.ts). 음수면 올린 사진.
const HAIR_PATHS = [
  "M15 24 Q16 9 30 9 Q44 9 45 24 Q38 16 30 17 Q22 16 15 24 Z",
  "M15 25 Q14 8 30 9 Q46 8 45 25 L41 18 L34 21 L27 17 L20 21 Z",
  "M14 27 Q13 10 30 10 Q47 10 46 27 Q44 18 30 15 Q18 18 14 27 Z",
];

export function Avatar({ n = 0, system = false, worker = false }: { n?: number; system?: boolean; worker?: boolean }) {
  if (isPhoto(n)) {
    return (
      <svg viewBox="0 0 60 72" aria-hidden="true">
        <ellipse cx="30" cy="68" rx="16" ry="3.5" fill="rgba(0,0,0,.12)" />
        <path d="M12 66 Q12 42 30 42 Q48 42 48 66 Z" fill={system ? "#141414" : "#a5d8ff"} stroke="#2b2b28" strokeWidth="2.5" />
        <defs><clipPath id={`ph${-n}`}><circle cx="30" cy="26" r="15" /></clipPath></defs>
        <image href={`/api/avatars/${-n}`} x="15" y="11" width="30" height="30" clipPath={`url(#ph${-n})`} preserveAspectRatio="xMidYMid slice" />
        <circle cx="30" cy="26" r="15" fill="none" stroke="#2b2b28" strokeWidth="2.5" />
      </svg>
    );
  }
  const l = decodeLook(n);
  const shirt = system ? "#141414" : SHIRTS[l.shirt];
  const hair = HAIR[l.hair];
  const skin = SKIN[l.skin];
  return (
    <svg viewBox="0 0 60 72" aria-hidden="true">
      <ellipse cx="30" cy="68" rx="16" ry="3.5" fill="rgba(0,0,0,.12)" />
      <path d="M12 66 Q12 42 30 42 Q48 42 48 66 Z" fill={shirt} stroke="#2b2b28" strokeWidth="2.5" />
      {system && <path d="M27 44 L30 56 L33 44 Z" fill="#ffe600" stroke="#2b2b28" strokeWidth="1.5" />}
      {worker && <rect x="20" y="50" width="20" height="8" rx="3" fill="#fff" stroke="#2b2b28" strokeWidth="1.5" />}
      <g className="hands">
        <circle cx="14" cy="58" r="4" fill={skin} stroke="#2b2b28" strokeWidth="2" />
        <circle cx="46" cy="58" r="4" fill={skin} stroke="#2b2b28" strokeWidth="2" />
      </g>
      {l.style === 2 && <path d="M15 26 Q13 44 20 46 L22 30 Z M45 26 Q47 44 40 46 L38 30 Z" fill={hair} stroke="#2b2b28" strokeWidth="2" strokeLinejoin="round" />}
      <circle cx="30" cy="26" r="15" fill={skin} stroke="#2b2b28" strokeWidth="2.5" />
      {l.style < 3 && <path d={HAIR_PATHS[l.style]} fill={hair} stroke="#2b2b28" strokeWidth="2" strokeLinejoin="round" />}
      <circle cx="24.5" cy="28" r="2.2" fill="#2b2b28" />
      <circle cx="35.5" cy="28" r="2.2" fill="#2b2b28" />
      <path d="M25 34 Q30 38 35 34" stroke="#2b2b28" strokeWidth="2" fill="none" strokeLinecap="round" />
      {l.extra === 1 && <g fill="none" stroke="#2b2b28" strokeWidth="1.8"><circle cx="24.5" cy="28" r="4.6" /><circle cx="35.5" cy="28" r="4.6" /><path d="M29.1 28 H30.9" /></g>}
      {l.extra === 2 && <path d="M13 21 Q14 7 30 7 Q46 7 47 21 Z M10 21 H50" fill={shirt === "#141414" ? "#ffe600" : shirt} stroke="#2b2b28" strokeWidth="2.2" strokeLinejoin="round" />}
      {(worker || l.extra === 3) && <path d="M15 24 Q15 12 30 12 Q45 12 45 24" stroke="#2b2b28" strokeWidth="2.5" fill="none" />}
      {(worker || l.extra === 3) && <rect x="12" y="22" width="5" height="9" rx="2" fill="#2b2b28" />}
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
