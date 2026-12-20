import { cookies } from "next/headers";
import type { Metadata } from "next";
import { isLang, txIn } from "./i18n";

/** 브라우저 탭 제목·설명을 고른 언어로 (쿠키 orch_lang). 한국어·영어 밖의 언어는 영어로 */
export async function metaLang() {
  const c = (await cookies()).get("orch_lang")?.value ?? "ko";
  return isLang(c) ? c : "ko";
}
export async function pageMeta(titleKo: string): Promise<Metadata> {
  const l = await metaLang();
  return { title: txIn(l, null, titleKo) };
}
