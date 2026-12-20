import { lang } from "./i18n";
// 한국어 조사 붙이기: 받침이 있으면 앞말, 없으면 뒷말. 예) josa("코다", "이/가") → "코다가", josa("하나팀", "이/가") → "하나팀이"
const hasBatchim = (w: string) => {
  const c = w.trim().slice(-1);
  if (!c) return false;
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[0-9]/.test(c)) return "013678".includes(c);
  if (/[a-z]/i.test(c)) return /[lmnr]/i.test(c);
  return false;
};
export function josa(word: string, pair: "이/가" | "을/를" | "은/는" | "과/와" | "이에요/예요" | "으로/로" | "아/야"): string {
  if (lang() !== "ko") return word; // 다른 언어에는 조사가 없다
  const [a, b] = pair.split("/");
  if (pair === "으로/로" && /ㄹ$|[을를일]$/.test(word.slice(-1))) return word + "로";
  return word + (hasBatchim(word) ? a : b);
}
/** 따옴표로 감싼 말 뒤에 조사: quoted("버그 고치기", "을/를") → "\"버그 고치기\"를" */
export function quoted(word: string, pair: Parameters<typeof josa>[1]): string {
  return `"${word}"` + josa(word, pair).slice(word.length); // 다른 언어면 따옴표만
}
