/**
 * 화면 번역 (서버·화면·체험판이 같이 쓰는 가벼운 번역 도구)
 *
 * - 원문(한국어)이 곧 열쇠: tx("기억하기") → 지금 언어 사전에서 찾고, 없으면 한국어 그대로.
 * - 빈칸: tx("{0}에게 일 맡기기", [name]) / tx("{n}개", { n: 3 })
 * - 기본 언어는 영어. 들어 있는 언어: 영어(사전 파일), 한국어(원문). 그 밖의 언어는 회사가 연결한 AI로 한 번 번역해서 저장해 둔다.
 * - 한국어 조사(josa)는 다른 언어일 때 저절로 빠진다 (src/lib/ko.ts).
 */
import en from "./i18n/en.json";

export type LangInfo = { code: string; name: string; native: string; rtl?: boolean };
/** 고를 수 있는 언어 (영어·한국어는 사전이 들어 있고, 나머지는 연결한 AI로 번역) */
export const LANGS: LangInfo[] = [
  { code: "en", name: "English", native: "English" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "ar", name: "Arabic", native: "العربية", rtl: true },
  { code: "fa", name: "Persian", native: "فارسی", rtl: true },
  { code: "ur", name: "Urdu", native: "اردو", rtl: true },
  { code: "he", name: "Hebrew", native: "עברית", rtl: true },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "zh", name: "Chinese (Simplified)", native: "简体中文" },
  { code: "zh-TW", name: "Chinese (Traditional)", native: "繁體中文" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
  { code: "fil", name: "Filipino", native: "Filipino" },
  { code: "km", name: "Khmer", native: "ខ្មែរ" },
  { code: "my", name: "Burmese", native: "မြန်မာ" },
  { code: "mn", name: "Mongolian", native: "Монгол" },
  { code: "uz", name: "Uzbek", native: "Oʻzbek" },
  { code: "kk", name: "Kazakh", native: "Қазақ" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "zu", name: "Zulu", native: "isiZulu" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
];
export const BUILTIN = ["ko", "en"];
export const langInfo = (code: string) => LANGS.find((l) => l.code === code);
export const isLang = (code: unknown): code is string => typeof code === "string" && LANGS.some((l) => l.code === code);

type Dict = Record<string, string>;
const DICTS: Record<string, Dict> = { en: en as Dict };
/** 앱의 기본 언어 */
export const DEFAULT_LANG = "en";
let cur = DEFAULT_LANG;
let dict: Dict = DICTS[DEFAULT_LANG];
const subs = new Set<() => void>();

// 서버: 요청·작업마다 그 회사의 언어를 따로 쓴다 (src/lib/i18n-server.ts 가 알려 줌)
type Ctx = { code: string; dict: Dict | null };
let resolver: (() => Ctx | undefined) | null = null;
export function setLangResolver(f: () => Ctx | undefined) { resolver = f; }
const now = (): Ctx => resolver?.() ?? { code: cur, dict };

/** 지금 언어 (화면: 고른 언어, 서버: 그 회사의 언어) */
export const lang = () => now().code;
/** 언어 바꾸기 (AI로 번역한 사전이면 함께 넘김) */
export function setLang(code: string, d?: Dict) {
  if (d) DICTS[code] = d;
  cur = isLang(code) ? code : DEFAULT_LANG;
  dict = cur === "ko" ? {} : DICTS[cur] ?? {};
  subs.forEach((f) => f());
}
export const hasDict = (code: string) => code === "ko" || !!DICTS[code];
export function onLang(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

type V = string | number | boolean | null | undefined;
type Vars = V[] | Record<string, V>;
const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => {
  if (!(k in (v as object))) return m;
  const x = (v as Record<string, V>)[k];
  return x === undefined || x === null || x === false || x === true ? "" : String(x);
}) : s);

/** 번역: 원문(한국어) → 지금 언어. 사전에 없으면 원문 그대로 */
export function tx(ko: string, v?: Vars): string {
  const c = now();
  if (c.code === "ko" || !ko) return fill(ko, v);
  const d = c.dict ?? DICTS[c.code] ?? {};
  // 그 언어 사전에 없으면 영어로 (한국어보다 읽을 수 있는 사람이 많다)
  return fill(d[ko] ?? d[ko.trim()] ?? (DICTS.en as Dict)[ko] ?? ko, v);
}

/** 서버에서 특정 언어로 번역 (엔진 알림 등). 사전은 호출하는 쪽이 넘긴다 */
export function txIn(code: string, d: Dict | null, ko: string, v?: Vars): string {
  if (code === "ko") return fill(ko, v);
  const table = d ?? DICTS[code] ?? {};
  return fill(table[ko] ?? (DICTS.en as Dict)[ko] ?? ko, v);
}
export const builtinDict = (code: string): Dict | null => DICTS[code] ?? null;
/** 영어 사전 (AI 번역의 참고 자료) */
export const EN: Dict = en as Dict;

const HANGUL = /[가-힣]/;
/**
 * 고정 글자 묶음(라벨 표, 예시 목록)을 읽을 때마다 지금 언어로 번역해 주는 포장.
 * 예) export const LABEL = trDeep({ a: "결재" }) → LABEL.a 를 읽는 순간 tx("결재")
 */
export function trDeep<T>(obj: T): T {
  if (obj === null || typeof obj !== "object") return obj;
  return new Proxy(obj as object, {
    get(target, key, recv) {
      const v = Reflect.get(target, key, recv);
      if (typeof v === "string") return HANGUL.test(v) ? tx(v) : v;
      if (v && typeof v === "object" && !(v instanceof RegExp) && !(v instanceof Date)) return trDeep(v);
      return v;
    },
  }) as T;
}
